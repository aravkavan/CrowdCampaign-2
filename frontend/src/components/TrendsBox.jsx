// Trends for this campaign, right on the campaign page: 10 trends, each tagged Join / Flip / Stay away.
// One short line each; "More" opens why, how and the source. "Minimise" folds the whole box to its heading
// (remembered in this browser). Everyone sees the trends; the head person and site admins can find or refresh them.
// Trend text can come from the web, so it is only ever shown as text, and only real http(s) links are links.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatDateTime, hostOf, safeHref } from '../lib/format.js';
import { Alert } from './ui.jsx';

const LABEL = { join: 'Join', flip: 'Flip', avoid: 'Stay away' };
const FROM = {
  web: 'From a live web search',
  intel: 'From this campaign’s market intel',
  ai: 'From the AI’s own knowledge (no web search): check before using',
};
const KEY = 'crowdcampaign.trends.minimised';

function readMinimised() {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

function Trend({ trend, index }) {
  const [open, setOpen] = useState(false);
  const href = trend.source?.url ? safeHref(trend.source.url) : null;
  const more = trend.why || trend.how || trend.source;
  return (
    <li className="trend">
      <span className="trend-rank" aria-hidden="true">{index + 1}</span>
      <span className={`trend-tag trend-${trend.label}`}>{LABEL[trend.label] ?? trend.label}</span>
      <div className="trend-body">
        <p className="trend-line">
          <strong>{trend.title}</strong> <span className="muted">{trend.line}</span>{' '}
          {more ? (
            <button
              type="button"
              className="more-toggle"
              aria-expanded={open}
              aria-label={`${open ? 'Show less' : 'Show more'} about ${trend.title}`}
              onClick={() => setOpen((value) => !value)}
            >
              {open ? 'Less' : 'More'}
            </button>
          ) : null}
        </p>
        {open ? (
          <div className="trend-more">
            {trend.why ? (
              <p>
                <b>Why:</b> {trend.why}
              </p>
            ) : null}
            {trend.how ? (
              <p>
                <b>{trend.label === 'avoid' ? 'Instead:' : 'How:'}</b> {trend.how}
              </p>
            ) : null}
            <p className="muted small">
              Source:{' '}
              {trend.source ? (
                href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {trend.source.title || hostOf(trend.source.url)}
                  </a>
                ) : (
                  trend.source.title
                )
              ) : (
                'general knowledge (check before using)'
              )}
            </p>
          </div>
        ) : null}
      </div>
    </li>
  );
}

export default function TrendsBox({ campaignId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [minimised, setMinimised] = useState(readMinimised);

  useEffect(() => {
    let alive = true;
    api(`/api/campaigns/${campaignId}/trends`)
      .then((result) => alive && setData(result))
      .catch((err) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, [campaignId]);

  function toggle() {
    const next = !minimised;
    setMinimised(next);
    try {
      localStorage.setItem(KEY, next ? '1' : '0');
    } catch {
      // private window: it just isn't remembered
    }
  }

  async function find() {
    setBusy(true);
    setError('');
    try {
      setData(await api(`/api/campaigns/${campaignId}/trends`, { method: 'POST' }));
      setMinimised(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data && !error) return null;
  const trends = data?.trends;
  const canRefresh = Boolean(data?.can_refresh);
  if (!trends && !canRefresh && !error) return null; // nothing to show yet, and this person can't start it

  const count = trends?.items?.length ?? 0;
  return (
    <section className="trends-box" aria-labelledby="trends-heading">
      <div className="trends-head">
        <h2 id="trends-heading" className="panel-title">
          Trends for this campaign{count ? <span className="trends-count"> {count}</span> : null}
        </h2>
        <span className="trends-actions">
          {canRefresh ? (
            <button type="button" className="text-button" onClick={find} disabled={busy}>
              {busy ? 'Finding trends… (up to a minute)' : trends ? 'Refresh trends' : 'Find trends'}
            </button>
          ) : null}
          {trends ? (
            <button type="button" className="text-button" onClick={toggle} aria-expanded={!minimised} aria-controls="trends-list">
              {minimised ? 'Show' : 'Minimise'}
            </button>
          ) : null}
        </span>
      </div>
      <Alert tone="error">{error}</Alert>
      {!trends && canRefresh && !busy ? (
        <p className="muted small">No trends yet. Press Find trends: everyone who opens this campaign will see them.</p>
      ) : null}
      {trends && !minimised ? (
        <div id="trends-list">
          <p className="muted small trends-from">
            {FROM[trends.grounded] ?? ''}
            {trends.made_at ? `, ${formatDateTime(trends.made_at)}` : ''}. Press More for why, how and the source.
          </p>
          {trends.note ? <p className="muted small">{trends.note}</p> : null}
          <ol className="trend-list">
            {trends.items.map((trend, index) => (
              <Trend key={`${trend.title}-${index}`} trend={trend} index={index} />
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}
