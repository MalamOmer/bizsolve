import { useState, type FormEvent } from 'react';
import { Choice, Field, Page } from '../components';
import { api } from '../lib/api';
import { has, loadSession, saveSession, type Business } from '../lib/session';

const MAX_LOGO = 80_000;

/** Shrinks a picture to a small square-ish logo that fits in the business record. */
async function shrinkLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('That file is not a picture.'));
      i.src = url;
    });
    for (const size of [240, 180, 120]) {
      const scale = Math.min(1, size / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const out of [canvas.toDataURL('image/png'), canvas.toDataURL('image/jpeg', 0.8)]) {
        if (out.length <= MAX_LOGO) return out;
      }
    }
    throw new Error('The picture is too big. Pick a smaller one.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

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
          <h2>Your business</h2>
          <div className="logo-pick">
            {form.logo ? <img src={form.logo} alt="Logo" /> : <span className="muted">No logo</span>}
            <label className="btn small">
              {form.logo ? 'Change logo' : 'Add logo'}
              <input type="file" accept="image/*" hidden onChange={(e) => pickLogo(e.target.files?.[0])} />
            </label>
            {form.logo && <button type="button" className="link small" onClick={() => set('logo', '')}>Remove</button>}
          </div>
          <Field label="Business name"><input {...text('name')} required /></Field>
          <Field label="What you sell" hint="For example provisions, pharmacy, fashion, phones"><input {...text('business_type')} /></Field>
          <Field label="Address"><textarea rows={2} {...text('address')} /></Field>
          <Field label="Business email"><input type="email" inputMode="email" {...text('email')} /></Field>
          <Field label="Thank-you note on receipts" hint="For example: Thank you for your patronage. Goods sold are not returnable after 7 days.">
            <input {...text('receipt_note')} maxLength={200} />
          </Field>
          {!has('receipt_branding') && <p className="muted">The logo, address and note show on receipts from BizBasic. They always show on invoices.</p>}
        </section>

        <section className="card form">
          <h2>Bank details for customers to pay</h2>
          <Field label="Bank"><input {...text('bank_name')} placeholder="For example GTBank, Opay, Moniepoint" /></Field>
          <Field label="Account name"><input {...text('bank_account_name')} /></Field>
          <Field label="Account number"><input inputMode="numeric" maxLength={10} {...text('bank_account_no')} /></Field>
        </section>

        <section className="card form">
          <h2>Registration and tax</h2>
          <Field label="CAC number" hint="Business name (BN) or company (RC) number"><input {...text('cac')} /></Field>
          <Field label="Tax ID (TIN)"><input {...text('tin')} /></Field>
          <p className="muted">These print on invoices and statements, ready for e-invoicing from July 2027.</p>
        </section>

        <section className="card form">
          <h2>Invoices and quotes</h2>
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
        <p className="muted">Saving needs the network.</p>
      </form>
    </Page>
  );
}
