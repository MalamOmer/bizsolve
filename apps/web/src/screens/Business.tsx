import { useEffect, useState, type FormEvent } from 'react';
import { shrinkImage } from '../lib/images';
import { Choice, Field, Page } from '../components';
import { api } from '../lib/api';
import { has, loadSession, saveSession, type Business } from '../lib/session';
import { t } from '../lib/i18n';

const MAX_LOGO = 80_000;

/** Shrinks a picture to a small square-ish logo that fits in the business record. */
const shrinkLogo = (file: File) => shrinkImage(file, { sizes: [240, 180, 120], maxChars: MAX_LOGO });

type Form = Required<Pick<Business,
  'name' | 'business_type' | 'address' | 'email' | 'logo' | 'receipt_note' | 'bank_name' | 'bank_account_name' | 'bank_account_no' |
  'tin' | 'cac' | 'invoice_prefix' | 'quote_prefix' | 'invoice_terms' | 'invoice_due_days' | 'invoice_style' | 'invoice_color'>>;

function formOf(b: Business): Form {
  return {
    name: b.name, business_type: b.business_type ?? '', address: b.address ?? '', email: b.email ?? '', logo: b.logo ?? '',
    receipt_note: b.receipt_note ?? '', bank_name: b.bank_name ?? '', bank_account_name: b.bank_account_name ?? '',
    bank_account_no: b.bank_account_no ?? '', tin: b.tin ?? '', cac: b.cac ?? '', invoice_prefix: b.invoice_prefix ?? 'INV',
    quote_prefix: b.quote_prefix ?? 'QT', invoice_terms: b.invoice_terms ?? '', invoice_due_days: b.invoice_due_days ?? 7,
    invoice_style: b.invoice_style ?? 'simple', invoice_color: b.invoice_color ?? '#1f7a4d',
  };
}

/** The owner's business details: what shows on receipts, invoices and statements. */
export function BusinessDetails() {
  const session = loadSession()!;
  const [form, setForm] = useState<Form>(() => formOf(session.business));
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const text = (k: keyof Form) => ({ value: String(form[k]), onChange: (e: { target: { value: string } }) => set(k, e.target.value as never) });

  async function pickLogo(file: File | undefined) {
    if (!file) return;
    try {
      set('logo', await shrinkLogo(file));
      setMsg('');
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      const { business } = await api<{ business: Business }>('/business', { method: 'PATCH', body: form, token: session.token });
      const current = loadSession();
      if (current) saveSession({ ...current, business: { ...current.business, ...business } });
      setMsg('Saved.');
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page title="Business details" back>
      <form className="form" onSubmit={submit}>
        <section className="card form">
          <h2>{t('Your business')}</h2>
          <div className="logo-pick">
            {form.logo ? <img src={form.logo} alt="Logo" /> : <span className="muted">{t('No logo')}</span>}
            <label className="btn small">
              {form.logo ? 'Change logo' : 'Add logo'}
              <input type="file" accept="image/*" hidden onChange={(e) => pickLogo(e.target.files?.[0])} />
            </label>
            {form.logo && <button type="button" className="link small" onClick={() => set('logo', '')}>{t('Remove')}</button>}
          </div>
          <Field label="Business name"><input {...text('name')} required /></Field>
          <Field label="What you sell" hint="For example provisions, pharmacy, fashion, phones"><input {...text('business_type')} /></Field>
          <Field label="Address"><textarea rows={2} {...text('address')} /></Field>
          <Field label="Business email"><input type="email" inputMode="email" {...text('email')} /></Field>
          <Field label="Thank-you note on receipts" hint="For example: Thank you for your patronage. Goods sold are not returnable after 7 days.">
            <input {...text('receipt_note')} maxLength={200} />
          </Field>
          {!has('receipt_branding') && <p className="muted">{t('The logo, address and note show on receipts from BizBasic. They always show on invoices.')}</p>}
        </section>

        <section className="card form">
          <h2>{t('Bank details for customers to pay')}</h2>
          <Field label="Bank"><input {...text('bank_name')} placeholder="For example GTBank, Opay, Moniepoint" /></Field>
          <Field label="Account name"><input {...text('bank_account_name')} /></Field>
          <Field label="Account number"><input inputMode="numeric" maxLength={10} {...text('bank_account_no')} /></Field>
        </section>

        <section className="card form">
          <h2>{t('Registration and tax')}</h2>
          <Field label="CAC number" hint="Business name (BN) or company (RC) number"><input {...text('cac')} /></Field>
          <Field label="Tax ID (TIN)"><input {...text('tin')} /></Field>
          <p className="muted">{t('These print on invoices and statements, ready for e-invoicing from July 2027.')}</p>
        </section>

        <section className="card form">
          <h2>{t('Invoices and quotes')}</h2>
          <div className="row">
            <Field label="Invoice numbers start with"><input {...text('invoice_prefix')} maxLength={10} /></Field>
            <Field label="Quote numbers start with"><input {...text('quote_prefix')} maxLength={10} /></Field>
          </div>
          <Field label="Days to pay">
            <input inputMode="numeric" value={String(form.invoice_due_days)} onChange={(e) => set('invoice_due_days', Math.min(365, Math.max(0, Number(e.target.value.replace(/\D/g, '')) || 0)))} />
          </Field>
          <Field label="Terms printed on every invoice"><textarea rows={3} {...text('invoice_terms')} /></Field>
          <Field label="Design">
            <Choice value={form.invoice_style} onChange={(v) => set('invoice_style', v)} options={[['simple', 'Simple'], ['bold', 'Bold'], ['classic', 'Classic']]} />
          </Field>
          <Field label="Colour"><input type="color" value={form.invoice_color} onChange={(e) => set('invoice_color', e.target.value)} /></Field>
        </section>

        <button className="btn primary block" disabled={busy}>{busy ? 'Saving…' : 'Save details'}</button>
        {msg && <p className={msg === 'Saved.' ? 'good' : 'bad'}>{msg}</p>}
        <p className="muted">{t('Saving needs the network.')}</p>
      </form>
      <TextSettings />
    </Page>
  );
}

interface Texts { ready: boolean; used: number; limit: number }

/** Texts the server sends for the business: reminders to customers and the owner's evening summary. */
function TextSettings() {
  const session = loadSession()!;
  const [texts, setTexts] = useState<Texts | null>(null);
  const [flags, setFlags] = useState({ auto_reminders: !!session.business.auto_reminders, summary_sms: !!session.business.summary_sms });
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api<Texts>('/business/texts', { token: session.token }).then(setTexts).catch(() => setTexts(null));
  }, [session.token]);

  async function toggle(k: keyof typeof flags) {
    const next = { ...flags, [k]: !flags[k] };
    setFlags(next);
    setMsg('');
    try {
      const { business } = await api<{ business: Business }>('/business', { method: 'PATCH', body: { [k]: next[k] }, token: session.token });
      const current = loadSession();
      if (current) saveSession({ ...current, business: { ...current.business, ...business } });
    } catch (err) {
      setFlags(flags);
      setMsg((err as Error).message);
    }
  }

  if (!texts) return null;
  return (
    <section className="card form">
      <h2>{t('Text messages')}</h2>
      {!texts.ready ? (
        <p className="muted">{t('Text messages are not switched on for Kirgasolve yet. You can still send reminders by WhatsApp.')}</p>
      ) : texts.limit === 0 ? (
        <p className="muted">{t('Kirgasolve can text payment reminders to your customers and the day\'s summary to you. Texts come with BizBasic and above.')}</p>
      ) : (
        <>
          {has('invoices') && (
            <label className="check">
              <input type="checkbox" checked={flags.auto_reminders} onChange={() => toggle('auto_reminders')} />
              <span>{t('Text customers a payment reminder on the reminder date of each invoice')}</span>
            </label>
          )}
          <label className="check">
            <input type="checkbox" checked={flags.summary_sms} onChange={() => toggle('summary_sms')} />
            <span>{t('Text me the day\'s summary at 8 PM')}</span>
          </label>
          <p className="muted">{t('{used} of {limit} texts used this month.', { used: texts.used, limit: texts.limit })}</p>
        </>
      )}
      {msg && <p className="bad">{msg}</p>}
    </section>
  );
}
