import { useEffect, useState, type FormEvent } from 'react';
import { Choice, Empty, Field, Page } from '../components';
import { api } from '../lib/api';
import { loadSession, ROLE_HELP, ROLE_LABEL, type Role } from '../lib/session';

type StaffRole = Exclude<Role, 'owner'>;
interface Member { id: string; name: string; phone: string; role: Role; active: boolean }

const ROLE_OPTIONS: [StaffRole, string][] = [
  ['cashier', 'Cashier'],
  ['storekeeper', 'Storekeeper'],
  ['manager', 'Manager'],
];

/** Shows 0803 123 4567 instead of +2348031234567. */
function localPhone(p: string): string {
  const d = p.replace(/^\+234/, '0');
  return d.length === 11 ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : d;
}

export function Staff() {
  const token = loadSession()?.token;
  const [staff, setStaff] = useState<Member[] | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  async function load() {
    try {
      const res = await api<{ staff: Member[] }>('/staff', { token });
      setStaff(res.staff);
      setError('');
    } catch (err) {
      setError((err as Error).message);
    }
  }
  useEffect(() => void load(), []);

  function replace(m: Member) {
    setStaff((list) => (list ?? []).map((x) => (x.id === m.id ? m : x)));
  }

  return (
    <Page title="Staff" back action={<button className="btn small primary" onClick={() => setAdding(!adding)}>+ Staff</button>}>
      <p className="muted">Each person logs in on their own phone with their phone number and PIN. You can see who made each sale.</p>
      {adding && <AddStaff token={token} onAdded={(m) => { setStaff((l) => [...(l ?? []), m]); setAdding(false); }} />}
      {error && <p className="error">{error}</p>}
      {staff && staff.length <= 1 && !adding && <Empty>Add a cashier or storekeeper so they can work without your PIN.</Empty>}
      <ul className="list card">
        {staff?.map((m) => (
          <li key={m.id}>
            <button className="line wide" onClick={() => setOpen(open === m.id ? null : m.id)} disabled={m.role === 'owner'}>
              <span>
                {m.name}
                <small className="muted"> {localPhone(m.phone)}</small>
              </span>
              <strong className={m.active ? '' : 'muted'}>{m.active ? ROLE_LABEL[m.role] : 'Switched off'}</strong>
            </button>
            {open === m.id && m.role !== 'owner' && <EditStaff token={token} member={m} onSaved={replace} />}
          </li>
        ))}
      </ul>
    </Page>
  );
}

function AddStaff({ token, onAdded }: { token?: string; onAdded: (m: Member) => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<StaffRole>('cashier');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api<{ staff: Member }>('/staff', { body: { name, phone, role, pin }, token });
      onAdded(res.staff);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2>Add staff</h2>
      <Field label="Name">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Musa Ibrahim" required />
      </Field>
      <Field label="Their phone number">
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="0803 123 4567" required />
      </Field>
      <Field label="What do they do?" hint={ROLE_HELP[role]}>
        <Choice value={role} onChange={setRole} options={ROLE_OPTIONS} />
      </Field>
      <Field label="Starting PIN" hint="Tell them this PIN in person. You can change it later.">
        <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" placeholder="4 digits" required minLength={4} />
      </Field>
      {error && <p className="error">{error}</p>}
      <button className="btn primary big" disabled={busy}>{busy ? 'Please wait…' : 'Add staff'}</button>
    </form>
  );
}

function EditStaff({ token, member, onSaved }: { token?: string; member: Member; onSaved: (m: Member) => void }) {
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function change(body: Partial<{ role: StaffRole; active: boolean; pin: string }>, done: string) {
    setBusy(true);
    setMsg('');
    try {
      const res = await api<{ staff: Member }>(`/staff/${member.id}`, { method: 'PATCH', body, token });
      onSaved(res.staff);
      setMsg(done);
      setPin('');
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="form inset">
      {member.active && (
        <>
          <Field label="Role" hint={ROLE_HELP[member.role as StaffRole]}>
            <Choice value={member.role as StaffRole} options={ROLE_OPTIONS} onChange={(role) => change({ role }, `${member.name} is now ${ROLE_LABEL[role].toLowerCase()}.`)} />
          </Field>
          <Field label="New PIN">
            <div className="row">
              <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" placeholder="4 digits" />
              <button type="button" className="btn" disabled={busy || pin.length !== 4} onClick={() => change({ pin }, 'PIN changed. Tell them the new PIN in person.')}>Save PIN</button>
            </div>
          </Field>
        </>
      )}
      <button
        type="button"
        className={member.active ? 'link danger' : 'btn primary'}
        disabled={busy}
        onClick={() =>
          member.active
            ? confirm(`Switch off ${member.name}? They will be logged out and cannot use Bizsolve for your shop.`) &&
              change({ active: false }, `${member.name} is switched off.`)
            : change({ active: true }, `${member.name} can log in again.`)
        }
      >
        {member.active ? 'Switch off this person' : 'Let them log in again'}
      </button>
      {msg && <p>{msg}</p>}
    </div>
  );
}
