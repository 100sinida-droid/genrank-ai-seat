'use strict';

/**
 * GET /api/brand?id=<entity id or slug>
 *
 * One call for the brand's "seat" screen. Server-side fan-out:
 *   1) /entities/{id}/overview            — seats, trend, questions, co-mentions, sources, regions
 *   2) /categories/{key}/rankings  (x3)   — previous rank -> seat change, seat list of the category
 *   3) /categories/{key}/matrix    (x3)   — mentions per AI service (ChatGPT / 네이버 / Claude / …)
 *   4) /regions                           — region names (cached 24 h)
 * Every part degrades on its own: if a rankings/matrix call fails the rest still renders.
 */

const { get, isDemo, TTL } = require('../lib/source');
const { query, sendJson, sendError, setCache } = require('../lib/http');
const D = require('../lib/derive');

const MAX_ENRICHED_CATEGORIES = 3;
const SEAT_LIST_ROWS = 8;
const CDN_SECONDS = 6 * 60 * 60;

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'GET 요청만 받습니다.' });
  }
  const id = (query(req).get('id') || '').trim();
  if (!id || id.length > 120) {
    return sendJson(res, 400, { ok: false, code: 'VALIDATION_ERROR', error: '찾을 브랜드(id 또는 slug)를 지정해 주세요.' });
  }

  try {
    const [overviewRes, regionsRes] = await Promise.all([
      get(`/entities/${encodeURIComponent(id)}/overview`, { language: 'ko' }),
      get('/regions', { language: 'ko' }, { ttlMs: TTL.regions }).catch(() => null),
    ]);
    const overview = overviewRes.data || {};
    const entity = overview.entity || { id, slug: id, name: id };
    const meId = entity.id || id;
    const meSlug = entity.slug || id;

    // ---- per-category enrichment (sequential over categories, gentle on the rate limit)
    const cats = (overview.categories || [])
      .slice()
      .sort((a, b) => (a.rank ?? 9999) - (b.rank ?? 9999));
    const enrichments = {};
    for (const category of cats.slice(0, MAX_ENRICHED_CATEGORIES)) {
      const key = encodeURIComponent(category.key);
      const [rankingsRes, matrixRes] = await Promise.all([
        get(`/categories/${key}/rankings`, { language: 'ko', limit: 50 }).catch(() => null),
        get(`/categories/${key}/matrix`, { language: 'ko', limit: 15, pin: meId }).catch(() => null),
      ]);
      enrichments[category.key] = {
        ranking: rankingsRes ? rankingsRes.data : null,
        matrix: matrixRes ? matrixRes.data : null,
      };
    }

    // ---- trend points by category key (overview.trend: last four kept editions)
    const trendByKey = {};
    for (const trend of overview.trend || []) {
      if (trend && trend.category && trend.category.key) trendByKey[trend.category.key] = trend.points || [];
    }

    const nameByKey = {};
    for (const category of cats) nameByKey[category.key] = category.name_ko || category.name_en || category.key;

    const categories = cats.map((category) => {
      const enrich = enrichments[category.key] || {};
      const rankingRows = (enrich.ranking && enrich.ranking.rankings) || [];
      const mine = rankingRows.find((row) => row.id === meId || row.slug === meSlug) || null;
      const previousRank = mine ? (mine.previous_rank ?? null) : null;
      const points = (trendByKey[category.key] || []).map((p) => ({ week_start: p.week_start, rank: p.rank, total: p.total }));
      return {
        key: category.key,
        name: category.name_ko || category.name_en || category.key,
        name_en: category.name_en || null,
        level: category.level ?? null,
        geo_mode: category.geo_mode ?? null,
        rank: category.rank ?? null,
        total: category.total ?? null,
        score: category.score ?? null,
        mentions_4w: category.mentions_4w ?? null,
        questions: category.questions ?? null,
        previous_rank: previousRank,
        change: mine ? D.seatChange(category.rank, previousRank) : null,
        enriched: Boolean(enrich.ranking || enrich.matrix),
        trend: points,
        rankings: enrich.ranking ? D.buildSeatList(rankingRows, meId, meSlug, SEAT_LIST_ROWS) : null,
        matrix: enrich.matrix ? D.buildSurfaceCards(enrich.matrix, meId, meSlug) : null,
      };
    });

    // ---- measured week: from a ranking response if we have one, else from runs/trend
    const rankingResponses = Object.values(enrichments).map((e) => e.ranking).filter(Boolean);
    const week = D.pickWeek({ rankings: rankingResponses, runs: overview.runs || [], trends: overview.trend || [] });

    const runs = (overview.runs || [])
      .filter((run) => run && (!run.scope || run.scope === 'national') && (!run.language || run.language === 'ko'))
      .sort((a, b) => String(b.week_start).localeCompare(String(a.week_start)));
    const latestRun = runs[0]
      ? {
          week_start: runs[0].week_start,
          status: runs[0].status || null,
          questions_total: runs[0].questions_total ?? null,
          questions_completed: runs[0].questions_completed ?? null,
          completed_at: runs[0].completed_at || null,
        }
      : null;

    const regions = D.buildRegions(overview.regions, regionsRes ? regionsRes.data : null)
      .map((r) => ({ ...r, category_name: nameByKey[r.category_key] || r.category_key }));

    const questions = (overview.questions || []).slice(0, 6).map((q) => ({
      slug: q.slug, text: q.text, status: q.status || 'active',
      inclusion_rate_4w: q.inclusion_rate_4w ?? null, mean_rank: q.mean_rank ?? null,
      from_week: q.from_week || null, to_week: q.to_week || null,
    }));

    const coMentions = (overview.co_mentions || []).slice(0, 8).map((c) => ({
      id: c.id, slug: c.slug, name: c.name, answers: c.answers ?? null, questions: c.questions ?? null, surfaces: c.surfaces ?? null,
    }));

    const sources = (overview.sources || []).slice(0, 8).map((s) => ({
      domain: s.domain, type: s.type || null, answers: s.answers ?? null, questions: s.questions ?? null, surfaces: s.surfaces ?? null,
    }));

    res.setHeader('X-Cache', overviewRes.cached ? (overviewRes.stale ? 'STALE' : 'HIT') : 'MISS');
    setCache(res, CDN_SECONDS);
    sendJson(res, 200, {
      ok: true,
      demo: isDemo(),
      source: 'GenRank.com',
      language: 'ko',
      week,
      entity: {
        id: meId,
        slug: meSlug,
        name: entity.name || id,
        type: entity.type || null,
        aliases: entity.aliases || [],
        website: entity.website || null,
        description: entity.description || null,
        score_summary: entity.score_summary || null,
      },
      categories,
      questions,
      co_mentions: coMentions,
      sources,
      regions: regions.slice(0, 12),
      partial: overview.partial || [],
      latest_run: latestRun,
    });
  } catch (error) {
    sendError(res, error);
  }
};
