import { api } from './api';
import { loadSession, roleOf } from './session';

/** The server sends its morning note and evening summary to owners and managers only. */
export function getsServerNotes(): boolean {
  const role = roleOf(loadSession());
  return role === 'owner' || role === 'manager';
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/**
 * Lets the server reach this phone while Kirgasolve is closed. Safe to call again: the browser gives back
 * the same subscription, and the server keeps one row per subscription. Fails quietly where push is missing.
 */
export async function subscribeToServer(): Promise<boolean> {
  const session = loadSession();
  if (!session || !getsServerNotes() || !('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const { key } = await api<{ key: string }>('/push/key');
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
    }
    const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return false;
    await api('/push/subscribe', { token: session.token, body: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } } });
    return true;
  } catch {
    return false;
  }
}

export async function unsubscribeFromServer(): Promise<void> {
  const session = loadSession();
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    if (session) await api('/push/subscribe', { method: 'DELETE', token: session.token, body: { endpoint: sub.endpoint } }).catch(() => undefined);
    await sub.unsubscribe();
  } catch {
    // Nothing to undo.
  }
}
