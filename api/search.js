'use strict';

/**
 * GET /api/search?q=<브랜드·가게 이름>
 * -> GenRank /entities/search (language=ko, limit=10), slimmed for the browser.
 */

const { get, isDemo } = require('../lib/source');
const { query, sendJson, sendError, setCache } = require('../lib/http');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'GET 요청만 받습니다.' });
  }
  const q = (query(req).get('q') || '').trim();
  if (q.length < 2) {
    return sendJson(res, 400, { ok: false, code: 'VALIDATION_ERROR', error: '브랜드·가게 이름을 두 글자 이상 적어 주세요.' });
  }
  if (q.length > 100) {
    return sendJson(res, 400, { ok: false, code: 'VALIDATION_ERROR', error: '검색어는 100자 이하로 적어 주세요.' });
  }

  try {
    const { data, cached, stale } = await get('/entities/search', { q, language: 'ko', limit: 10 });
    const entities = (data.entities || []).map((e) => ({
      id: e.id,
      slug: e.slug,
      name: e.name,
      type: e.type || null,
      aliases: (e.aliases || []).slice(0, 3),
      website: e.website || null,
      categories: (e.categories || []).map((c) => ({ key: c.key, name: c.name_ko || c.name_en || c.key })),
      score_summary: e.score_summary || null,
      match: e.match || null,
    }));

    res.setHeader('X-Cache', cached ? (stale ? 'STALE' : 'HIT') : 'MISS');
    setCache(res, 600); // search answers: 10 min on the CDN
    sendJson(res, 200, {
      ok: true,
      demo: isDemo(),
      source: 'GenRank.com',
      query: q,
      total: entities.length,
      entities,
    });
  } catch (error) {
    sendError(res, error);
  }
};
