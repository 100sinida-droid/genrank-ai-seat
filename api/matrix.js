'use strict';

/**
 * GET /api/matrix?key=<category key>&entity=<entity id>
 * "AI별 자리" for a category that /api/brand did not preload (4th category and beyond).
 * -> GenRank /categories/{key}/matrix?pin=<entity>
 */

const { get, isDemo } = require('../lib/source');
const { query, sendJson, sendError, setCache } = require('../lib/http');
const D = require('../lib/derive');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'GET 요청만 받습니다.' });
  }
  const params = query(req);
  const key = (params.get('key') || '').trim();
  const entity = (params.get('entity') || '').trim();
  if (!key || !entity || key.length > 120 || entity.length > 120) {
    return sendJson(res, 400, { ok: false, code: 'VALIDATION_ERROR', error: 'key와 entity를 함께 지정해 주세요.' });
  }

  try {
    const { data, cached, stale } = await get(
      `/categories/${encodeURIComponent(key)}/matrix`,
      { language: 'ko', limit: 15, pin: entity }
    );
    const cards = D.buildSurfaceCards(data, entity, entity);
    res.setHeader('X-Cache', cached ? (stale ? 'STALE' : 'HIT') : 'MISS');
    setCache(res, 6 * 60 * 60);
    sendJson(res, 200, { ok: true, demo: isDemo(), source: 'GenRank.com', key, matrix: cards });
  } catch (error) {
    sendError(res, error);
  }
};
