/**
 * Fingerprint or face unlock with the phone's own sensor (WebAuthn). It is a second way
 * to open the app on this phone, next to the PIN. Nothing about the finger leaves the phone.
 */
const KEY = 'bizsolve.bio';

const toB64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const random = () => crypto.getRandomValues(new Uint8Array(32));

function stored(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

/** Whether this phone has a fingerprint or face sensor the browser can use. */
export async function bioAvailable(): Promise<boolean> {
  try {
    return typeof PublicKeyCredential !== 'undefined' && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

export function bioOn(userId: string): boolean {
  return Boolean(stored()[userId]);
}

/** Asks the phone to register a fingerprint for this user. Returns false if they cancel. */
export async function bioEnroll(userId: string, name: string): Promise<boolean> {
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: random(),
        rp: { name: 'Kirgasolve' },
        user: { id: new TextEncoder().encode(userId), name, displayName: name },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;
    if (!cred) return false;
    localStorage.setItem(KEY, JSON.stringify({ ...stored(), [userId]: toB64(cred.rawId) }));
    return true;
  } catch {
    return false;
  }
}

/** Asks for the fingerprint. True when the phone confirms it is the same person. */
export async function bioUnlock(userId: string): Promise<boolean> {
  const id = stored()[userId];
  if (!id) return false;
  try {
    const got = await navigator.credentials.get({
      publicKey: { challenge: random(), allowCredentials: [{ type: 'public-key', id: fromB64(id) }], userVerification: 'required', timeout: 60_000 },
    });
    return Boolean(got);
  } catch {
    return false;
  }
}

export function bioForget(userId: string): void {
  const all = stored();
  delete all[userId];
  localStorage.setItem(KEY, JSON.stringify(all));
}
