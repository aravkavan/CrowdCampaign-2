// The trend finder on the campaign page. Mounted at /api/campaigns.
//
//   GET  /api/campaigns/:id/trends   anyone logged in: the saved list (null before the first press), and can_refresh
//   POST /api/campaigns/:id/trends   the head person or a site admin: find the trends now and save them
//
// Everyone sees the trends, because they help people pitch. Only the head person and site admins can refresh them,
// at most once a minute per campaign (TRENDS_REST_SECONDS), since each press can cost a web search and an AI call.
import { Router } from 'express';
import { config } from '../config.js';
import { query } from '../db.js';
import { requireAuth } from '../auth/requireAuth.js';
import { HttpError } from '../lib/http.js';
import { canResearch } from '../services/research.js';
import { findTrends } from '../services/trends.js';
import { loadCampaign } from './campaigns.js';

export const trendsRouter = Router();

const busy = new Set(); // campaigns whose trends are being found right now (one press at a time)

async function saved(campaignId) {
  const { rows } = await query('SELECT trends, made_at FROM campaign_trends WHERE campaign_id = $1', [campaignId]);
  return rows[0] ? { ...rows[0].trends, made_at: rows[0].made_at } : null;
}

trendsRouter.get('/:id/trends', requireAuth, async (req, res) => {
  const campaign = await loadCampaign(req.params.id, req.user.id);
  res.json({ trends: await saved(campaign.id), can_refresh: canResearch(campaign, req.user) });
});

trendsRouter.post('/:id/trends', requireAuth, async (req, res) => {
  const campaign = await loadCampaign(req.params.id, req.user.id);
  if (!canResearch(campaign, req.user)) throw new HttpError(403, 'Only this campaign’s head person or a site admin can refresh the trends.');
  const before = await saved(campaign.id);
  const since = before ? (Date.now() - new Date(before.made_at).getTime()) / 1000 : Infinity;
  if (since < config.trends.restSeconds) {
    throw new HttpError(429, `These trends are brand new. Try again in ${Math.ceil(config.trends.restSeconds - since)} seconds.`);
  }
  if (busy.has(campaign.id)) throw new HttpError(409, 'The trends for this campaign are being found right now.');
  busy.add(campaign.id);
  try {
    const trends = await findTrends(campaign);
    const { made_at: _madeAt, ...stored } = trends;
    await query(
      `INSERT INTO campaign_trends (campaign_id, trends, made_by, made_at) VALUES ($1, $2, $3, now())
       ON CONFLICT (campaign_id) DO UPDATE SET trends = EXCLUDED.trends, made_by = EXCLUDED.made_by, made_at = now()`,
      [campaign.id, JSON.stringify(stored), req.user.id],
    );
    res.json({ trends: await saved(campaign.id), can_refresh: true });
  } finally {
    busy.delete(campaign.id);
  }
});
