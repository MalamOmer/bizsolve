import { db, getMeta, setMeta, SYNC_TABLES, type SyncTable } from './db';
import { api, ApiError } from './api';
import { loadSession, saveSession, type Role, type Session } from './session';

/**
 * Asks the server for this person's current role. If the owner changed it, the phone drops its
 * copy of the records and fetches them again, so a cashier never keeps a manager's view.
 */
async function checkRole(token: string): Promise<void> {
  const me = await api<{ user: { role: Role }; business: Session['business'] }>('/me', { token });
  const session = loadSession();
  if (!session) return;
  const synced = await getMeta<Role | null>('syncRole', null);
  if (synced && synced !== me.user.role) {
    await db.transaction('rw', [...SYNC_TABLES.map((t) => db[t]), db.meta], async () => {
      for (const t of SYNC_TABLES) await db[t].clear();
      await setMeta('cursor', 0);
    });
  }
  await setMeta('syncRole', me.user.role);
  if (session.user.role !== me.user.role || JSON.stringify(session.business) !== JSON.stringify({ ...session.business, ...me.business })) {
    saveSession({ ...session, user: { ...session.user, role: me.user.role }, business: { ...session.business, ...me.business } });
    window.dispatchEvent(new Event('bizsolve:role-changed'));
  }
}

const BATCH = 200;
const PUSH_BYTES = 1_200_000;
let running: Promise<SyncResult> | null = null;

export interface SyncResult { ok: boolean; pushed: number; pulled: number; error?: string }

/** Sends local changes, then fetches changes made on other phones. Safe to call often. */
export function syncNow(): Promise<SyncResult> {
  running ??= doSync().finally(() => (running = null));
  return running;
}

async function doSync(): Promise<SyncResult> {
  const session = loadSession();
  if (!session) return { ok: false, pushed: 0, pulled: 0, error: 'Not logged in' };
  if (!navigator.onLine) return { ok: false, pushed: 0, pulled: 0, error: 'Offline' };
  const token = session.token;
  let pushed = 0;
  let pulled = 0;
  try {
    // 1. Push the outbox in batches.
    for (;;) {
      const entries = await db.outbox.limit(BATCH).toArray();
      if (!entries.length) break;
      const changes = [];
      const sent: typeof entries = [];
      let size = 0;
      for (const e of entries) {
        const row = await db[e.table].get(e.id);
        // Keep each request well under the server's 2 MB limit; receipt photos are large.
        const rowSize = row ? JSON.stringify(row).length : 0;
        if (sent.length && size + rowSize > PUSH_BYTES) break;
        size += rowSize;
        sent.push(e);
        if (row) changes.push({ table: e.table, row });
      }
      await api('/sync/push', { body: { changes }, token });
      // Only clear entries that were not edited again while we were sending.
      await db.transaction('rw', db.outbox, async () => {
        for (const e of sent) {
          const current = await db.outbox.get(e.key);
          if (current && current.v === e.v) await db.outbox.delete(e.key);
        }
      });
      pushed += changes.length;
      if (sent.length === entries.length && entries.length < BATCH) break;
    }

    // 2. Check the role is still the same, then pull changes since our cursor.
    await checkRole(token);
    let cursor = await getMeta<number>('cursor', 0);
    for (;;) {
      const res = await api<{ changes: Partial<Record<SyncTable, any[]>>; cursor: number; hasMore: boolean }>(
        `/sync/pull?since=${cursor}`,
        { token },
      );
      await db.transaction('rw', [...SYNC_TABLES.map((t) => db[t]), db.meta], async () => {
        for (const t of SYNC_TABLES) {
          for (const incoming of res.changes[t] ?? []) {
            const { server_seq: _seq, ...row } = incoming;
            const local = await db[t].get(row.id);
            if (!local || local.updated_at < row.updated_at) {
              await (db[t] as any).put(row);
              pulled++;
            }
          }
        }
        await setMeta('cursor', res.cursor);
      });
      cursor = res.cursor;
      if (!res.hasMore) break;
    }
    await setMeta('lastSync', Date.now());
    return { ok: true, pushed, pulled };
  } catch (err) {
    // The owner switched this login off, or the login has expired: sign out of this phone.
    if (err instanceof ApiError && err.status === 401) window.dispatchEvent(new Event('bizsolve:signed-out'));
    return { ok: false, pushed, pulled, error: (err as Error).message };
  }
}

/** Syncs on start, every minute, and when the network returns. */
export function startAutoSync(): () => void {
  syncNow();
  const timer = setInterval(syncNow, 60_000);
  const online = () => syncNow();
  window.addEventListener('online', online);
  return () => {
    clearInterval(timer);
    window.removeEventListener('online', online);
  };
}
