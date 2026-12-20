import { Page } from '../components';
import { dateTime } from '../lib/dates';
import { naira } from '../lib/money';
import { FEATURE_LABEL, PLANS } from '../lib/plans';
import { loadSession, planId } from '../lib/session';
import { t } from '../lib/i18n';

/** The four Kirgasolve plans, with the business's own plan marked. */
export function Plans() {
  const session = loadSession();
  const current = planId(session);
  const until = session?.business.plan_until;
  return (
    <Page title="Your plan" back>
      <p className="muted">{t('Each plan has everything in the plan before it. Moving plans never removes what you have recorded.')}</p>
      {PLANS.map((p) => (
        <section key={p.id} className={p.id === current ? 'card plan on' : 'card plan'}>
          <div className="line">
            <h2>{p.name}</h2>
            <strong>{p.price ? `${naira(p.price)} a month` : 'Free'}</strong>
          </div>
          {p.id === current && (
            <p className="role-note">Your plan{until && p.id !== 'free' ? ` until ${dateTime(until)}` : ''}</p>
          )}
          <p className="muted">
            {p.logins === 1 ? '1 login, for the owner' : `${p.logins} logins, the owner included`} ·{' '}
            {Number.isFinite(p.products) ? `up to ${p.products.toLocaleString('en-NG')} products` : 'any number of products'}
          </p>
          <ul className="ticks">
            {p.adds.map((f) => <li key={f}>{FEATURE_LABEL[f]}</li>)}
          </ul>
        </section>
      ))}
      <p className="muted center">{t('Paying for a plan in the app is coming soon. Until then the Kirgasolve team moves your plan for you.')}</p>
    </Page>
  );
}
