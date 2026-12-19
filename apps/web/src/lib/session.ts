export interface Session {
  token: string;
  user: { id: string; name: string; phone: string; email: string | null; role: 'owner' | 'staff' };
  business: { id: string; name: string; business_type: string; phone: string };
  pinCheck: string; // salted hash of the PIN, so the app can unlock offline
}

const KEY = 'bizsolve.session';

export function loadSession(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}
export function saveSession(s: Session): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}
export function clearSession(): void {
  localStorage.removeItem(KEY);
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
