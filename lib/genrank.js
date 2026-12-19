'use strict';

/**
 * GenRank.com API v2 client (server side only).
 *
 * The API key never leaves the server: it is read from the GENRANK_API_KEY
 * environment variable and sent as `Authorization: Bearer <key>`.
 * Every answer is kept in a small in-process TTL cache so one warm function
 * answers many visitors from a single API call.
 *
 * Docs: https://www.genrank.com/api/v2/docs.md
 */

const DEFAULT_BASE = 'https://www.genrank.com/api/v2';
const REQUEST_TIMEOUT_MS = Number(process.env.GENRANK_TIMEOUT_MS || 8000);
const CACHE_LIMIT = 400;
const DAY_MS = 24 * 60 * 60 * 1000;

const TTL = {
  data: 6 * 60 * 60 * 1000, // rankings change weekly; 6 hours is plenty
  regions: DAY_MS,
  week: 60 * 1000, // /runs is cached 60 s on the GenRank side too
};

/** @type {Map<string, {data:any, etag:string|null, expiresAt:number}>} */
const cache = new Map();

class GenRankError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'GenRankError';
    this.status = options.status || 502; // status we return to the browser
    this.code = options.code || 'UPSTREAM_ERROR';
    this.retryAfter = options.retryAfter || null;
    this.upstreamStatus = options.upstreamStatus || null;
  }
}

function apiBase() {
  return (process.env.GENRANK_API_BASE || DEFAULT_BASE).replace(/\/+$/, '');
}

function apiKey() {
  return (process.env.GENRANK_API_KEY || '').trim();
}

function hasApiKey() {
  return apiKey().length > 0;
}

function buildUrl(path, params) {
  const url = new URL(apiBase() + path);
  for (const [name, value] of Object.entries(params || {})) {
    if (value === undefined || value === null || value === '') continue;
    url.searchParams.set(name, String(value));
  }
  return url.toString();
}

function mapUpstreamError(status, body, headers) {
  const code = (body && body.code) || null;
  const message = (body && body.error) || `GenRank API 오류 (${status})`;
  const retryAfter = headers && headers.get('retry-after');
  if (status === 400) {
    return new GenRankError(message, { status: 400, code: code || 'VALIDATION_ERROR', upstreamStatus: 400 });
  }
  if (status === 401 || status === 403) {
    return new GenRankError('GenRank API 키가 거부되었어요. 서버의 GENRANK_API_KEY를 확인해 주세요.', {
      status: 502, code: 'GENRANK_AUTH', upstreamStatus: status,
    });
  }
  if (status === 404 || status === 410) {
    return new GenRankError(message, { status: 404, code: code || (status === 410 ? 'GONE' : 'NOT_FOUND'), upstreamStatus: status });
  }
  if (status === 429) {
    const quota = code === 'QUOTA_EXCEEDED';
    return new GenRankError(
      quota ? '오늘의 GenRank API 호출 한도를 다 썼어요. 내일(한국 시간 0시)에 다시 채워집니다.' : '요청이 잠시 많아요. 잠깐 뒤에 다시 시도해 주세요.',
      { status: 429, code: code || 'RATE_LIMITED', retryAfter: retryAfter ? Number(retryAfter) : null, upstreamStatus: 429 }
    );
  }
  if (status === 503) {
    return new GenRankError('GenRank.com이 잠시 응답하지 않아요. 잠깐 뒤에 다시 시도해 주세요.', {
      status: 503, code: 'UNAVAILABLE', retryAfter: retryAfter ? Number(retryAfter) : null, upstreamStatus: 503,
    });
  }
  return new GenRankError('GenRank.com에서 예상하지 못한 오류가 났어요.', { status: 502, code: 'UPSTREAM_ERROR', upstreamStatus: status });
}

function remember(key, entry) {
  if (cache.size >= CACHE_LIMIT && !cache.has(key)) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
  cache.set(key, entry);
}

/**
 * GET a GenRank API path with caching.
 * @returns {Promise<{data:any, cached:boolean, stale:boolean}>}
 */
async function request(path, params, options = {}) {
  const ttlMs = options.ttlMs || TTL.data;
  const url = buildUrl(path, params);
  const now = Date.now();
  const hit = cache.get(url);

  if (hit && !options.bypassCache && hit.expiresAt > now) {
    return { data: hit.data, cached: true, stale: false };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response;
  try {
    const headers = { Authorization: `Bearer ${apiKey()}`, Accept: 'application/json' };
    if (hit && hit.etag) headers['If-None-Match'] = hit.etag;
    response = await fetch(url, { headers, signal: controller.signal });
  } catch (error) {
    clearTimeout(timer);
    if (hit) return { data: hit.data, cached: true, stale: true };
    if (error && error.name === 'AbortError') {
      throw new GenRankError('GenRank.com 응답이 늦어지고 있어요. 잠깐 뒤에 다시 시도해 주세요.', { status: 504, code: 'UPSTREAM_TIMEOUT' });
    }
    throw new GenRankError('GenRank.com에 연결하지 못했어요.', { status: 502, code: 'UPSTREAM_UNREACHABLE' });
  }
  clearTimeout(timer);

  if (response.status === 304 && hit) {
    hit.expiresAt = now + ttlMs;
    return { data: hit.data, cached: true, stale: false };
  }

  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (_) { body = null; }

  if (!response.ok) {
    // Serve the last good answer when the upstream is throttled or down.
    if (hit && (response.status === 429 || response.status >= 500)) {
      return { data: hit.data, cached: true, stale: true };
    }
    throw mapUpstreamError(response.status, body, response.headers);
  }

  remember(url, { data: body, etag: response.headers.get('etag'), expiresAt: now + ttlMs });
  return { data: body, cached: false, stale: false };
}

module.exports = { request, hasApiKey, GenRankError, TTL };
