'use strict';

/**
 * Demo source: answers with the same shapes as the GenRank API v2 routes
 * from demo/demo-data.json. Used only when GENRANK_API_KEY is not set, so the
 * app can be opened, read and tested without a key. Every payload is marked
 * demo: true and the UI shows a "데모 데이터" badge.
 */

const fixture = require('../demo/demo-data.json');
const { GenRankError } = require('./genrank');

const ok = (data) => ({ data, cached: false, stale: false, demo: true });

function findOverview(idOrSlug) {
  const key = decodeURIComponent(idOrSlug);
  if (fixture.overviews[key]) return fixture.overviews[key];
  for (const overview of Object.values(fixture.overviews)) {
    if (overview.entity.id === key) return overview;
  }
  return null;
}

function request(path, params = {}) {
  if (path === '/regions') return ok(fixture.regions);
  if (path === '/runs') return ok(fixture.runs);

  if (path === '/entities/search') {
    const q = String(params.q || '').trim().toLowerCase();
    const entities = fixture.search_index.filter((e) =>
      e.name.toLowerCase().includes(q) ||
      (e.aliases || []).some((alias) => alias.toLowerCase().includes(q))
    );
    return ok({ meta: { demo: true }, entities });
  }

  let match = path.match(/^\/entities\/([^/]+)\/overview$/);
  if (match) {
    const overview = findOverview(match[1]);
    if (!overview) throw new GenRankError('데모 데이터에 없는 브랜드예요.', { status: 404, code: 'NOT_FOUND' });
    return ok(overview);
  }

  match = path.match(/^\/categories\/([^/]+)\/rankings$/);
  if (match) {
    const rankings = fixture.rankings[decodeURIComponent(match[1])];
    if (!rankings) throw new GenRankError('데모 데이터에 없는 카테고리예요.', { status: 404, code: 'NOT_FOUND' });
    return ok(rankings);
  }

  match = path.match(/^\/categories\/([^/]+)\/matrix$/);
  if (match) {
    const key = decodeURIComponent(match[1]);
    const pin = params.pin ? decodeURIComponent(String(params.pin)) : null;
    let matrix = null;
    for (const [name, value] of Object.entries(fixture.matrices)) {
      if (name.startsWith(key + '::')) {
        const row = value.rows.find((r) => r.id === pin || r.slug === pin);
        if (row || !pin) { matrix = value; break; }
      }
    }
    if (!matrix) throw new GenRankError('데모 데이터에 없는 표예요.', { status: 404, code: 'NOT_FOUND' });
    return ok(matrix);
  }

  throw new GenRankError('데모 데이터에 없는 경로예요.', { status: 404, code: 'NOT_FOUND' });
}

module.exports = { request };
