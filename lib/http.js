'use strict';

/** Tiny helpers shared by the /api handlers (plain Node req/res, no framework). */

const { GenRankError } = require('./genrank');

function query(req) {
  return new URL(req.url || '/', 'http://localhost').searchParams;
}

function sendJson(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.end(JSON.stringify(body));
}

/**
 * Let Vercel's edge cache keep a response for `seconds` (0 = no CDN cache).
 * Data changes weekly, so a cached answer also saves GenRank API quota.
 */
function setCache(res, seconds, staleWhileRevalidateSeconds) {
  if (!seconds) {
    res.setHeader('Cache-Control', 'no-store');
    return;
  }
  const swr = staleWhileRevalidateSeconds || seconds * 4;
  res.setHeader('Cache-Control', `public, s-maxage=${seconds}, stale-while-revalidate=${swr}`);
}

function sendError(res, error) {
  const known = error instanceof GenRankError;
  const status = known ? error.status : 500;
  const body = {
    ok: false,
    code: (error && error.code) || 'INTERNAL_ERROR',
    error: known ? error.message : '서버에서 문제가 생겼어요. 잠시 뒤에 다시 시도해 주세요.',
  };
  if (error && error.retryAfter) {
    body.retryAfter = error.retryAfter;
    res.setHeader('Retry-After', String(error.retryAfter));
  }
  if (!known) console.error('[ai-seat] unexpected error', error);
  sendJson(res, status, body, { 'Cache-Control': 'no-store' });
}

module.exports = { query, sendJson, sendError, setCache };
