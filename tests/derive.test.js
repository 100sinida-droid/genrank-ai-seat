'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../lib/derive');

test('weekInfo: 2026-12-13 week is labelled 2026-51주차, Sunday to Saturday', () => {
  const info = D.weekInfo('2026-12-13', '2026-12-06');
  assert.equal(info.label, '2026-51주차');
  assert.equal(info.range, '12.13(일) ~ 12.19(토)');
  assert.equal(info.previous_label, '2026-50주차');
  assert.equal(info.week_start, '2026-12-13');
});

test('isoWeek matches the ISO calendar', () => {
  assert.deepEqual(D.isoWeek('2026-12-19'), { year: 2026, week: 51 });
  assert.deepEqual(D.isoWeek('2026-01-01'), { year: 2026, week: 1 });
});

test('seatChange: up / down / same / new', () => {
  assert.equal(D.seatChange(1, 3).direction, 'up');
  assert.equal(D.seatChange(1, 3).amount, 2);
  assert.equal(D.seatChange(5, 2).direction, 'down');
  assert.equal(D.seatChange(5, 2).amount, 3);
  assert.equal(D.seatChange(4, 4).direction, 'same');
  assert.equal(D.seatChange(4, null).direction, 'new');
});

test('buildSeatList keeps the top rows and always includes the brand', () => {
  const rankings = Array.from({ length: 12 }, (_, i) => ({
    id: `e${i + 1}`, slug: `s${i + 1}`, name: `brand${i + 1}`, rank: i + 1, score: 100 - i, previous_rank: i + 1,
  }));
  const top = D.buildSeatList(rankings, 'e2', 's2', 5);
  assert.equal(top.length, 5);
  assert.equal(top.find((r) => r.is_me).name, 'brand2');
  const outside = D.buildSeatList(rankings, 'e11', 's11', 5);
  assert.equal(outside.length, 6);
  assert.equal(outside[5].is_me, true);
  assert.equal(outside[5].beyond_top, true);
});

test('buildSurfaceCards turns matrix cells into per-AI rates', () => {
  const matrix = {
    window: { from_week: '2026-11-22', to_week: '2026-12-13' },
    surfaces: [
      { model_id: 'a', name: 'ChatGPT', role: 'scored', weight: 0.5 },
      { model_id: 'b', name: 'Claude', role: 'scored', weight: 0.5 },
    ],
    rows: [
      { id: 'me', slug: 'me', name: '나', rank: 1, cells: [{ model_id: 'a', trials: 10, mentions: 8 }, { model_id: 'b', trials: 10, mentions: 2 }], total: { trials: 20, mentions: 10 } },
    ],
  };
  const cards = D.buildSurfaceCards(matrix, 'me', 'me');
  assert.equal(cards.surfaces[0].rate, 0.8);
  assert.equal(cards.surfaces[1].rate, 0.2);
  assert.equal(cards.best.name, 'ChatGPT');
  assert.equal(cards.worst.name, 'Claude');
  assert.equal(D.buildSurfaceCards(matrix, 'someone-else', 'x'), null);
});

test('buildRegions resolves region names from the catalog and falls back to slug', () => {
  const catalog = { regions: [{ id: 'r1', slug: 'gangnam', name_ko: '서울 강남구', level: 'sigungu' }] };
  const out = D.buildRegions([
    { region_id: 'r1', region_slug: 'gangnam', category_key: 'c', rank: 2, score: 1, week_start: '2026-12-13' },
    { region_id: 'r2', region_slug: 'busan-haeundae', category_key: 'c', rank: 1, score: 2, week_start: '2026-12-13' },
  ], catalog);
  assert.equal(out[0].name, '서울 강남구');
  assert.equal(out[1].name, 'busan-haeundae');
});

test('pickWeek prefers ranking response, then runs', () => {
  const fromRanking = D.pickWeek({ rankings: [{ week_start: '2026-12-13', previous_week: '2026-12-06', methodology_version: '7.1' }] });
  assert.equal(fromRanking.label, '2026-51주차');
  assert.equal(fromRanking.methodology_version, '7.1');
  // regional runs are ignored: the latest national (ko) run is the 2026-12-06 week
  const fromRuns = D.pickWeek({ runs: [{ week_start: '2026-12-06', scope: 'national', language: 'ko' }, { week_start: '2026-12-13', scope: 'regional', language: 'ko' }] });
  assert.equal(fromRuns.label, '2026-50주차');
  assert.equal(D.pickWeek({}), null);
});
