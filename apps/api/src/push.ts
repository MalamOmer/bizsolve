import webpush from 'web-push';
import type { Db } from './db.js';

/**
 * Phone notifications that arrive when Kirgasolve is closed (Web Push).
 * The keys come from VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY when set on the host. Otherwise the server
 * makes a pair once and keeps it in the database (app_settings), so nothing has to be set by hand.
 */
export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export interface Pusher {
  publicKey(): Promise<string>;
  send(sub: { endpoint: string; p256dh: string; auth: string }, msg: PushMessage): Promise<'sent' | 'gone' | 'failed'>;
}

export function webPusher(db: Db, env: NodeJS.ProcessEnv = process.env): Pusher {
  let keys: Promise<{ publicKey: string; privateKey: string }> | undefined;
  const subject = env.VAPID_SUBJECT || 'https://bizsolve.vercel.app';

  const load = () =>
    (keys ??= (async () => {
      if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY };
      const made = webpush.generateVAPIDKeys();
      // Two servers starting at once keep whichever pair was saved first.
      await db.query("INSERT INTO app_settings (key, value) VALUES ('vapid', $1) ON CONFLICT (key) DO NOTHING", [JSON.stringify(made)]);
      const { rows } = await db.query<{ value: string }>("SELECT value FROM app_settings WHERE key = 'vapid'");
      return JSON.parse(rows[0]!.value) as { publicKey: string; privateKey: string };
    })().catch((err) => {
      keys = undefined;
      throw err;
    }));

  return {
    async publicKey() {
      return (await load()).publicKey;
    },
    async send(sub, msg) {
      const k = await load();
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(msg),
          { vapidDetails: { subject, publicKey: k.publicKey, privateKey: k.privateKey }, TTL: 12 * 60 * 60, timeout: 10_000 },
        );
        return 'sent';
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        return status === 404 || status === 410 ? 'gone' : 'failed';
      }
    },
  };
}

/** Keeps messages in memory, for tests. */
export function memoryPusher(): Pusher & { sent: { endpoint: string; msg: PushMessage }[] } {
  const sent: { endpoint: string; msg: PushMessage }[] = [];
  return {
    sent,
    async publicKey() {
      return 'test-public-key';
    },
    async send(sub, msg) {
      sent.push({ endpoint: sub.endpoint, msg });
      return 'sent';
    },
  };
}

/** Sends to every phone of the business's owner and managers. Subscriptions that are gone are removed. */
export async function pushToManagers(db: Db, pusher: Pusher, businessId: string, msg: PushMessage): Promise<number> {
  const { rows } = await db.query<{ endpoint: string; p256dh: string; auth: string }>(
    `SELECT s.endpoint, s.p256dh, s.auth FROM push_subscriptions s JOIN users u ON u.id = s.user_id
      WHERE s.business_id = $1 AND u.active AND u.role IN ('owner', 'manager')`,
    [businessId],
  );
  let n = 0;
  for (const sub of rows) {
    const r = await pusher.send(sub, msg);
    if (r === 'sent') n++;
    if (r === 'gone') await db.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [sub.endpoint]);
  }
  return n;
}
