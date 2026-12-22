import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Empty, Field, Icon, Page } from '../components';
import { db, newId, remove, save, type CustomerGroup } from '../lib/db';
import { naira } from '../lib/money';
import { useBalances } from '../lib/queries';
import { loadSession } from '../lib/session';
import { t } from '../lib/i18n';

/** Price groups: wholesale buyers, staff, loyal customers. Each gets a set percentage off at the counter. */
export function Groups() {
  const data = useLiveQuery(async () => {
    const groups = (await db.customer_groups.toArray()).filter((g) => !g.deleted).sort((a, b) => a.name.localeCompare(b.name));
    const count = new Map<string, number>();
    for (const c of await db.customers.toArray()) if (!c.deleted && c.group_id) count.set(c.group_id, (count.get(c.group_id) ?? 0) + 1);
    return { groups, count };
  });
  const [form, setForm] = useState<{ id?: string; name: string; pct: string } | null>(null);
  const [error, setError] = useState('');
  if (!data) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const pct = Number(form!.pct || 0);
    if (!form!.name.trim()) return setError(t('Enter a name.'));
    if (!(pct >= 0 && pct <= 90)) return setError(t('The discount must be between 0 and 90 percent.'));
    const old = form!.id ? data!.groups.find((g) => g.id === form!.id) : undefined;
    const row: Omit<CustomerGroup, 'created_at' | 'updated_at' | 'deleted'> = { ...(old ?? {}), id: form!.id ?? newId(), name: form!.name.trim(), discount_pct: pct };
    await save({ customer_groups: [row] });
    setForm(null);
    setError('');
  }

  return (
    <Page title="Price groups" back action={<button className="btn small primary" onClick={() => setForm({ name: '', pct: '' })}>{t('+ Group')}</button>}>
      <p className="muted">{t('Put a customer in a group from their page. When you pick them at the counter, their prices come down by the group discount.')}</p>
      {form && (
        <form className="card form" onSubmit={submit}>
          <Field label="Group name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('Wholesale buyers')} /></Field>
          <Field label="Discount (%)"><input inputMode="decimal" value={form.pct} onChange={(e) => setForm({ ...form, pct: e.target.value })} placeholder="5" /></Field>
          {error && <p className="error">{error}</p>}
          <div className="row"><button type="button" className="btn" onClick={() => setForm(null)}>{t('Back')}</button><button className="btn primary">{t('Save')}</button></div>
        </form>
      )}
      {data.groups.length === 0 && !form && <Empty icon="users">{t('No price groups yet.')}</Empty>}
      <ul className="list card">
        {data.groups.map((g) => (
          <li key={g.id} className="list-row">
            <span className="grow"><strong>{g.name}</strong><small>{t('{pct}% off', { pct: g.discount_pct })} · {t('{n} customers', { n: data.count.get(g.id) ?? 0 })}</small></span>
            <button className="btn small" onClick={() => setForm({ id: g.id, name: g.name, pct: String(g.discount_pct) })}>{t('Change')}</button>
            {!data.count.get(g.id) && <button className="link small danger" onClick={() => void remove('customer_groups', g.id)}>{t('Remove')}</button>}
          </li>
        ))}
      </ul>
    </Page>
  );
}

type Audience = 'all' | 'owing' | 'recent' | 'quiet' | `group:${string}`;
const wa = (phone: string) => phone.replace(/\D/g, '').replace(/^0/, '234');

/**
 * One message to many customers on WhatsApp: a new stock arrival, a holiday sale. The phone opens WhatsApp for
 * each person in turn, so every message goes from the owner's own number and people who know them see it.
 */
export function BulkMessage() {
  const business = loadSession()!.business;
  const balances = useBalances();
  const data = useLiveQuery(async () => {
    const customers = (await db.customers.toArray()).filter((c) => !c.deleted && c.phone.replace(/\D/g, '').length >= 10);
    const last = new Map<string, number>();
    for (const s of await db.sales.toArray()) if (!s.deleted && s.customer_id) last.set(s.customer_id, Math.max(last.get(s.customer_id) ?? 0, s.created_at));
    const groups = (await db.customer_groups.toArray()).filter((g) => !g.deleted);
    return { customers, last, groups };
  });
  const [audience, setAudience] = useState<Audience>('all');
  const [text, setText] = useState(() => t('Hello {name}, new goods have arrived at {shop}. Come and see us.').replace('{shop}', business.name));
  const [sent, setSent] = useState<Set<string>>(new Set());
  if (!data || !balances) return null;
  const now = Date.now();
  const people = data.customers.filter((c) => {
    if (audience === 'owing') return (balances.get(c.id) ?? 0) > 0;
    if (audience === 'recent') return now - (data.last.get(c.id) ?? 0) < 30 * 86_400_000;
    if (audience === 'quiet') return data.last.has(c.id) && now - data.last.get(c.id)! >= 60 * 86_400_000;
    if (audience.startsWith('group:')) return c.group_id === audience.slice(6);
    return true;
  }).sort((a, b) => a.name.localeCompare(b.name));
  const messageFor = (name: string, owed: number) => text.replaceAll('{name}', name.split(' ')[0] ?? name).replaceAll('{owed}', naira(owed));

  return (
    <Page title="Message customers" back>
      <section className="card form">
        <Field label="Who">
          <select value={audience} onChange={(e) => { setAudience(e.target.value as Audience); setSent(new Set()); }}>
            <option value="all">{t('Everyone with a phone number')}</option>
            <option value="owing">{t('Customers who owe you')}</option>
            <option value="recent">{t('Bought in the last 30 days')}</option>
            <option value="quiet">{t('Have not bought for 60 days')}</option>
            {data.groups.map((g) => <option key={g.id} value={`group:${g.id}`}>{g.name}</option>)}
          </select>
        </Field>
        <Field label="Message" hint={t('{name} becomes each first name. {owed} becomes what they owe.')}>
          <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <p className="muted">{t('Send only to people who know your shop. Tap each name to open WhatsApp with the message ready.')}</p>
      </section>
      {people.length === 0 && <Empty icon="users">{t('No customers with a phone number in this list.')}</Empty>}
      {people.length > 0 && (
        <section className="card">
          <div className="section-head"><h2>{t('{n} people', { n: people.length })}</h2><span className="muted">{t('{n} sent', { n: sent.size })}</span></div>
          {people.map((c) => (
            <div key={c.id} className="list-row">
              <span className="grow"><Link to={`/debts/${c.id}`}>{c.name}</Link><small>{c.phone}</small></span>
              <a className={`btn small ${sent.has(c.id) ? '' : 'primary'}`} href={`https://wa.me/${wa(c.phone)}?text=${encodeURIComponent(messageFor(c.name, Math.max(balances.get(c.id) ?? 0, 0)))}`}
                target="_blank" rel="noreferrer" onClick={() => setSent(new Set(sent).add(c.id))}>
                <Icon name={sent.has(c.id) ? 'check' : 'whatsapp'} size={16} />{t(sent.has(c.id) ? 'Sent' : 'Send')}
              </a>
            </div>
          ))}
        </section>
      )}
    </Page>
  );
}
