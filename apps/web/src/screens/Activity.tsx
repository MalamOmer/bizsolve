import { useEffect, useState } from 'react';
import { Empty, Page } from '../components';
import { api } from '../lib/api';
import { dateTime } from '../lib/dates';
import { loadSession } from '../lib/session';
import { t } from '../lib/i18n';

interface Entry { id: string; at: number; table_name: string; row_id: string; action: string; summary: string; user_id: string | null; user_name: string }

/** Who did what and when, read from the server so it covers every phone. */
export function Activity() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [person, setPerson] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);

  async function load(before?: number) {
    setLoading(true);
    setError('');
    try {
      const q = new URLSearchParams();
      if (before) q.set('before', String(before));
      if (person) q.set('user', person);
      const res = await api<{ activity: Entry[] }>(`/activity?${q}`, { token: loadSession()?.token });
      setEntries((old) => (before ? [...old, ...res.activity] : res.activity));
      setMore(res.activity.length === 100);
    } catch (e) {
      setError(t((e as Error).message));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); }, [person]); // eslint-disable-line react-hooks/exhaustive-deps

  const people = [...new Map(entries.filter((e) => e.user_id).map((e) => [e.user_id!, e.user_name])).entries()];
  const days = new Map<string, Entry[]>();
  for (const e of entries) {
    const d = new Date(e.at).toDateString();
    days.set(d, [...(days.get(d) ?? []), e]);
  }

  return (
    <Page title="Activity log" back layout="narrow">
      <p className="muted">{t('Every change made on any phone, newest first. Use it to trace missing money or stock.')}</p>
      {(people.length > 1 || person) && (
        <select value={person} onChange={(e) => setPerson(e.target.value)} aria-label={t('Show one person')}>
          <option value="">{t('Everyone')}</option>
          {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      )}
      {error && <p className="error">{error}</p>}
      {!loading && !error && entries.length === 0 && <Empty>{t('Nothing yet. Changes show here once they reach the cloud.')}</Empty>}
      {[...days.entries()].map(([day, list]) => (
        <section key={day} className="card">
          <h2>{new Date(list[0]!.at).toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'short' })}</h2>
          <ul className="list">
            {list.map((e) => (
              <li key={e.id} className="line">
                <span className="stack">
                  <span>{e.summary}</span>
                  <small className="muted">{e.user_name || t('Someone')} · {dateTime(e.at)}</small>
                </span>
                <small className={e.action === 'deleted' || e.action === 'cancelled' ? 'bad' : 'muted'}>{t(e.action)}</small>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {more && <button className="btn block" disabled={loading} onClick={() => load(entries[entries.length - 1]!.at)}>{t('Show older')}</button>}
    </Page>
  );
}
