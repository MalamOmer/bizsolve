import { Page } from '../components';
import { t } from '../lib/i18n';

const QUESTIONS: [string, string][] = [
  ['Does Kirgasolve work without network?', 'Yes. Sell, add stock and record debts with no network. Everything is kept on your phone and goes to the cloud the next time you have network. The cloud sign beside the title shows a number while changes are waiting.'],
  ['How do I add my staff?', 'Open More, then Staff and roles. Add their name, phone number and a starting PIN. They log in on their own phone with that number and PIN. A cashier can sell but cannot see your profit or change prices.'],
  ['What if I lose my phone?', 'Your records are in the cloud. Log in on another phone with your phone number and PIN and everything comes back. Records not yet synced on the lost phone cannot be recovered, so open the app with network now and then.'],
  ['How do I record a customer who owes me?', 'On the Sell screen, pick the customer and choose Owing as the payment. Kirgasolve adds it to what they owe. When they pay, open Who owes me, pick them and record the payment.'],
  ['How is my profit worked out?', 'Sales, less what the goods cost you, less expenses. Enter the cost price of each item and record your expenses, or your profit will look bigger than it is.'],
  ['How do I count my stock again?', 'Open the item on the Stock screen, change the stock and pick Count fix, then enter the number you counted. Kirgasolve records the difference, so you can see what went where.'],
  ['How do I change my plan?', 'Open More and tap the plan. Choose the plan you want. Everything you have recorded stays, whichever plan you are on.'],
  ['How do I put Kirgasolve on my home screen?', 'On Android, open the menu in Chrome and tap Install app or Add to Home screen. On iPhone, tap Share in Safari, then Add to Home Screen. It then opens like any other app.'],
  ['I forgot my PIN', 'A staff member can ask the owner to set a new PIN for them on the Staff screen. If you are the owner, contact Kirgasolve support from the phone number on your account.'],
];

const SUPPORT_WHATSAPP = (import.meta.env.VITE_SUPPORT_WHATSAPP as string | undefined)?.replace(/\D/g, '');
const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL as string | undefined;

export function Help() {
  return (
    <Page title="Help" back>
      <section className="card">
        <h2>{t('Common questions')}</h2>
        <div className="faq">
          {QUESTIONS.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      {(SUPPORT_WHATSAPP || SUPPORT_EMAIL) && (
        <section className="card">
          <h2>{t('Talk to us')}</h2>
          <p className="muted">{t('Tell us what you were doing and what you saw. A screenshot helps.')}</p>
          <div className="row">
            {SUPPORT_WHATSAPP && <a className="btn primary" href={`https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent('Hello Kirgasolve, I need help with ')}`} target="_blank" rel="noreferrer">{t('WhatsApp us')}</a>}
            {SUPPORT_EMAIL && <a className="btn" href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Kirgasolve help')}`}>{t('Email us')}</a>}
          </div>
        </section>
      )}
    </Page>
  );
}
