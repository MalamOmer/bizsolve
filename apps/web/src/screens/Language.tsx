import { Icon, Page } from '../components';
import { getLang, LANGS, setLang, t } from '../lib/i18n';

/** Pick English or Hausa. The app reloads in the new language. */
export function Language() {
  const now = getLang();
  return (
    <Page title="Language" back>
      <ul className="list card tight settings">
        {LANGS.map(([l, name]) => (
          <li key={l}>
            <button type="button" className="row-btn" onClick={() => l !== now && setLang(l)} aria-pressed={l === now}>
              <span className="grow">{name}</span>
              {l === now && <Icon name="check" size={20} />}
            </button>
          </li>
        ))}
      </ul>
      <p className="muted">{t('Messages sent to customers and the privacy notice are still in English.')}</p>
    </Page>
  );
}
