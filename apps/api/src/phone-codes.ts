import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import type { Db } from './db.js';
import { sendLogged, type SmsSender } from './sms.js';

export type CodePurpose = 'signup' | 'pin';

const LIFE_MS = 10 * 60 * 1000;
const MAX_TRIES = 5;
/** At most 3 codes to one number in 15 minutes, and 6 in a day. */
const WINDOW_MS = 15 * 60 * 1000;
const PER_WINDOW = 3;
const PER_DAY = 6;
/** All the codes the server may send in one day, so a flood of sign-ups cannot empty the Termii balance. */
export const DAILY_CODES = Number(process.env.SMS_DAILY_CODE_LIMIT ?? 500);

const hash = (secret: string, phone: string, purpose: string, code: string) =>
  createHmac('sha256', secret).update(`${phone}|${purpose}|${code}`).digest('hex');

export type IssueResult = { ok: true } | { ok: false; status: number; error: string };

export async function issueCode(db: Db, sms: SmsSender, secret: string, phone: string, purpose: CodePurpose, now = Date.now()): Promise<IssueResult> {
  if (!sms.ready) return { ok: false, status: 503, error: 'Text messages are not switched on yet.' };
  const { rows } = await db.query<{ sent_count: number; window_start: string }>(
    'SELECT sent_count, window_start FROM phone_codes WHERE phone = $1 AND purpose = $2',
    [phone, purpose],
  );
  const prev = rows[0];
  const sameWindow = prev && now - Number(prev.window_start) < WINDOW_MS;
  if (sameWindow && prev.sent_count >= PER_WINDOW) return { ok: false, status: 429, error: 'Too many codes. Wait 15 minutes and try again.' };
  const today = await db.query<{ n: string; mine: string }>(
    `SELECT COUNT(*) AS n, COUNT(*) FILTER (WHERE phone = $2) AS mine FROM sms_log WHERE kind = 'code' AND created_at > $1`,
    [now - 86_400_000, phone],
  );
  if (Number(today.rows[0]?.mine ?? 0) >= PER_DAY) return { ok: false, status: 429, error: 'Too many codes today. Try again tomorrow.' };
  if (Number(today.rows[0]?.n ?? 0) >= DAILY_CODES) return { ok: false, status: 503, error: 'Codes cannot be sent right now. Try again later.' };

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await db.query(
    `INSERT INTO phone_codes (phone, purpose, code_hash, expires_at, tries, sent_count, window_start)
     VALUES ($1, $2, $3, $4, 0, 1, $5)
     ON CONFLICT (phone, purpose) DO UPDATE SET code_hash = $3, expires_at = $4, tries = 0,
       sent_count = CASE WHEN $6 THEN phone_codes.sent_count + 1 ELSE 1 END,
       window_start = CASE WHEN $6 THEN phone_codes.window_start ELSE $5 END`,
    [phone, purpose, hash(secret, phone, purpose, code), now + LIFE_MS, now, Boolean(sameWindow)],
  );
  const text = purpose === 'signup'
    ? `Your Kirgasolve code is ${code}. It works for 10 minutes. Do not share it with anyone.`
    : `Your Kirgasolve code to set a new PIN is ${code}. It works for 10 minutes. If you did not ask for it, ignore this text.`;
  const sent = await sendLogged(db, sms, { businessId: null, kind: 'code', to: phone, text });
  return sent ? { ok: true } : { ok: false, status: 502, error: 'The code could not be sent. Check the number and try again.' };
}

/** True when the code matches. A matched code is used up. Five wrong tries use it up too. */
export async function checkCode(db: Db, secret: string, phone: string, purpose: CodePurpose, code: string, now = Date.now()): Promise<boolean> {
  const { rows } = await db.query<{ code_hash: string; expires_at: string; tries: number }>(
    'SELECT code_hash, expires_at, tries FROM phone_codes WHERE phone = $1 AND purpose = $2',
    [phone, purpose],
  );
  const row = rows[0];
  if (!row || row.code_hash === '' || Number(row.expires_at) < now || row.tries >= MAX_TRIES) return false;
  const want = Buffer.from(row.code_hash, 'hex');
  const got = Buffer.from(hash(secret, phone, purpose, code.trim()), 'hex');
  if (want.length === got.length && timingSafeEqual(want, got)) {
    await db.query("UPDATE phone_codes SET code_hash = '' WHERE phone = $1 AND purpose = $2", [phone, purpose]);
    return true;
  }
  await db.query('UPDATE phone_codes SET tries = tries + 1 WHERE phone = $1 AND purpose = $2', [phone, purpose]);
  return false;
}
