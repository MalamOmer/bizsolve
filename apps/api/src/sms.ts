import { randomUUID } from 'node:crypto';
import type { Db } from './db.js';

/**
 * Text messages go out through Termii (termii.com), a Nigerian SMS company.
 * Set these on the host to switch texts on:
 *   TERMII_API_KEY    the key from the Termii dashboard
 *   TERMII_SENDER_ID  the sender name Termii approved for the account, 3 to 11 letters (default Kirgasolve)
 *   TERMII_BASE_URL   the API address shown in the Termii dashboard (default https://v3.api.termii.com)
 *   TERMII_CHANNEL    dnd (default) reaches numbers on Do Not Disturb and is the route Termii asks for codes;
 *                     it must be switched on by Termii support. generic is the other choice.
 * Without TERMII_API_KEY no text is sent and the app works as before.
 */
export interface SmsSender {
  ready: boolean;
  send(to: string, text: string): Promise<{ ok: true } | { ok: false; error: string }>;
}

export function termiiSender(env: NodeJS.ProcessEnv = process.env): SmsSender {
  const key = env.TERMII_API_KEY ?? '';
  const from = env.TERMII_SENDER_ID || 'Kirgasolve';
  const base = (env.TERMII_BASE_URL || 'https://v3.api.termii.com').replace(/\/+$/, '');
  const channel = env.TERMII_CHANNEL === 'generic' ? 'generic' : 'dnd';
  return {
    ready: key !== '',
    async send(to, text) {
      if (!key) return { ok: false, error: 'Text messages are not set up' };
      try {
        const res = await fetch(`${base}/api/sms/send`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ api_key: key, to: to.replace(/^\+/, ''), from, sms: text, type: 'plain', channel }),
          signal: AbortSignal.timeout(10_000),
        });
        const body = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
        if (res.ok && (body.code === 'ok' || /success/i.test(body.message ?? ''))) return { ok: true };
        return { ok: false, error: `Termii ${res.status}: ${(body.message ?? '').slice(0, 200)}` };
      } catch (err) {
        return { ok: false, error: `Termii could not be reached: ${(err as Error).message}`.slice(0, 200) };
      }
    },
  };
}

/** A sender that keeps messages in memory, for tests. */
export function memorySender(): SmsSender & { sent: { to: string; text: string }[] } {
  const sent: { to: string; text: string }[] = [];
  return { ready: true, sent, async send(to, text) { sent.push({ to, text }); return { ok: true }; } };
}

/** Text messages count as one page at 160 plain letters; ₦ and Hausa hooked letters would cut a page to 70. */
export function plainText(s: string): string {
  const map: Record<string, string> = { '₦': 'N', 'ɓ': 'b', 'Ɓ': 'B', 'ɗ': 'd', 'Ɗ': 'D', 'ƙ': 'k', 'Ƙ': 'K', 'ƴ': 'y', 'Ƴ': 'Y', '’': "'", '‘': "'", '“': '"', '”': '"', '…': '...' };
  return s.replace(/[₦ɓƁɗƊƙƘƴƳ’‘“”…]/g, (c) => map[c] ?? c);
}

/** Sends one text and records it, so the count per business is known. */
export async function sendLogged(
  db: Db,
  sms: SmsSender,
  m: { businessId: string | null; kind: string; refId?: string | null; to: string; text: string },
): Promise<boolean> {
  const r = await sms.send(m.to, plainText(m.text));
  await db.query(
    'INSERT INTO sms_log (id, business_id, kind, ref_id, phone, ok, error, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
    [randomUUID(), m.businessId, m.kind, m.refId ?? null, m.to, r.ok, r.ok ? '' : r.error, Date.now()],
  );
  return r.ok;
}

/** Texts a business has sent since the start of this month (Lagos time). */
export async function textsThisMonth(db: Db, businessId: string, now = Date.now()): Promise<number> {
  const { rows } = await db.query<{ n: string }>(
    'SELECT COUNT(*) AS n FROM sms_log WHERE business_id = $1 AND ok AND created_at >= $2',
    [businessId, monthStart(now)],
  );
  return Number(rows[0]?.n ?? 0);
}

/** Lagos is UTC+1 all year, with no summer time. */
export const LAGOS_MS = 60 * 60 * 1000;
export function dayStart(now: number): number {
  const local = now + LAGOS_MS;
  return local - (local % 86_400_000) - LAGOS_MS;
}
export function dayKey(now: number): string {
  return new Date(now + LAGOS_MS).toISOString().slice(0, 10);
}
export function monthStart(now: number): number {
  const d = new Date(now + LAGOS_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - LAGOS_MS;
}
