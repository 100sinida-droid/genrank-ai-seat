'use strict';

/**
 * Small pure helpers that turn GenRank API responses into the compact shapes
 * the browser draws. No network here, so everything in this file is unit-testable.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'];

function toUtcDate(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function addDays(dateStr, days) {
  const date = toUtcDate(dateStr);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** ISO 8601 week number of a calendar date (YYYY-MM-DD). */
function isoWeek(dateStr) {
  const date = toUtcDate(dateStr);
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
  return { year: date.getUTCFullYear(), week };
}

function formatMonthDay(dateStr) {
  const date = toUtcDate(dateStr);
  return `${date.getUTCMonth() + 1}.${date.getUTCDate()}`;
}

/**
 * A GenRank week starts Sunday 00:00 KST and runs to Saturday.
 * GenRank labels the week by the ISO week of its Saturday (2026-12-13 -> 2026-51주차).
 */
function weekInfo(weekStart, previousWeek) {
  if (!weekStart) return null;
  const saturday = addDays(weekStart, 6);
  const iso = isoWeek(saturday);
  const info = {
    week_start: weekStart,
    previous_week: previousWeek || null,
    label: `${iso.year}-${String(iso.week).padStart(2, '0')}주차`,
    range: `${formatMonthDay(weekStart)}(일) ~ ${formatMonthDay(saturday)}(토)`,
    weekday: WEEKDAY_KO[toUtcDate(weekStart).getUTCDay()],
  };
  if (previousWeek) {
    const prevIso = isoWeek(addDays(previousWeek, 6));
    info.previous_label = `${prevIso.year}-${String(prevIso.week).padStart(2, '0')}주차`;
  }
  return info;
}

/** Rank change against the previous kept edition. */
function seatChange(rank, previousRank) {
  if (rank === null || rank === undefined) return { direction: 'none', amount: 0, text: '순위 없음' };
  if (previousRank === null || previousRank === undefined) return { direction: 'new', amount: 0, text: '이번 주 새로 진입' };
  if (rank < previousRank) return { direction: 'up', amount: previousRank - rank, text: `지난주보다 ${previousRank - rank}계단 상승` };
  if (rank > previousRank) return { direction: 'down', amount: rank - previousRank, text: `지난주보다 ${rank - previousRank}계단 하락` };
  return { direction: 'same', amount: 0, text: '지난주와 같은 자리' };
}

function rate(mentions, trials) {
  if (!trials || trials <= 0) return null;
  return Math.round((mentions / trials) * 1000) / 1000; // 3 decimal places
}

/**
 * Top rows of a category ranking, always including "me" (the brand being viewed).
 */
function buildSeatList(rankings, meId, meSlug, limit = 8) {
  const rows = Array.isArray(rankings) ? rankings : [];
  const isMe = (row) => (meId && row.id === meId) || (meSlug && row.slug === meSlug);
  const top = rows.slice(0, limit).map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    rank: row.rank,
    score: row.score,
    previous_rank: row.previous_rank ?? null,
    change: seatChange(row.rank, row.previous_rank ?? null),
    is_me: isMe(row),
  }));
  if (meId && !top.some((row) => row.is_me)) {
    const mine = rows.find(isMe);
    if (mine) {
      top.push({
        id: mine.id, slug: mine.slug, name: mine.name, rank: mine.rank, score: mine.score,
        previous_rank: mine.previous_rank ?? null,
        change: seatChange(mine.rank, mine.previous_rank ?? null), is_me: true, beyond_top: true,
      });
    }
  }
  return top;
}

/**
 * Per-AI-service mention counts for one brand, from /categories/{key}/matrix.
 * matrix.rows[].cells are in matrix.surfaces order.
 */
function buildSurfaceCards(matrix, meId, meSlug) {
  if (!matrix || !Array.isArray(matrix.surfaces) || !Array.isArray(matrix.rows)) return null;
  const isMe = (row) => (meId && row.id === meId) || (meSlug && row.slug === meSlug);
  const row = matrix.rows.find(isMe);
  if (!row) return null;
  const cells = row.cells || [];
  const surfaces = matrix.surfaces.map((surface, index) => {
    const cell = cells[index] || {};
    const trials = cell.trials ?? 0;
    const mentions = cell.mentions ?? 0;
    return {
      model_id: surface.model_id,
      name: surface.name,
      role: surface.role,
      weight: surface.weight,
      trials,
      mentions,
      rate: rate(mentions, trials),
    };
  });
  const withRate = surfaces.filter((s) => s.rate !== null);
  const best = withRate.slice().sort((a, b) => b.rate - a.rate)[0] || null;
  const worst = withRate.slice().sort((a, b) => a.rate - b.rate)[0] || null;
  return {
    window: matrix.window || null,
    surfaces,
    total: { trials: row.total ? row.total.trials : null, mentions: row.total ? row.total.mentions : null },
    best: best ? { name: best.name, rate: best.rate } : null,
    worst: worst ? { name: worst.name, rate: worst.rate } : null,
    rank: row.rank ?? null,
  };
}

/** Region rows of /entities/{id}/overview, with names from /regions when available. */
function buildRegions(overviewRegions, regionsCatalog) {
  const byId = new Map();
  if (regionsCatalog && Array.isArray(regionsCatalog.regions)) {
    for (const region of regionsCatalog.regions) {
      byId.set(region.id, region);
    }
  }
  return (Array.isArray(overviewRegions) ? overviewRegions : []).map((row) => {
    const meta = byId.get(row.region_id);
    return {
      region_id: row.region_id,
      name: meta ? meta.name_ko : (row.region_slug || row.region_id),
      slug: meta ? meta.slug : row.region_slug,
      level: meta ? meta.level : null,
      category_key: row.category_key,
      rank: row.rank,
      score: row.score,
      week_start: row.week_start,
    };
  });
}

/** Pick the measured week from whatever the responses carry. */
function pickWeek({ rankings = [], runs = [], trends = [], overviewMeta = null } = {}) {
  let weekStart = null;
  let previousWeek = null;
  let methodology = null;
  for (const r of rankings) {
    if (r && r.week_start) {
      weekStart = weekStart || r.week_start;
      previousWeek = previousWeek || r.previous_week || null;
      methodology = methodology || r.methodology_version || null;
    }
  }
  if (!weekStart) {
    const national = runs
      .filter((run) => run && run.week_start && (run.scope || 'national') === 'national')
      .filter((run) => !run.language || run.language === 'ko')
      .sort((a, b) => String(b.week_start).localeCompare(String(a.week_start)));
    if (national.length) weekStart = national[0].week_start;
  }
  if (!weekStart) {
    for (const t of trends) {
      const points = (t && t.points) || [];
      for (const p of points) if (p && p.week_start) weekStart = weekStart && weekStart > p.week_start ? weekStart : p.week_start;
    }
  }
  if (!weekStart && overviewMeta && typeof overviewMeta === 'object') {
    weekStart = overviewMeta.week_start || null;
  }
  if (!weekStart) return null;
  return { ...weekInfo(weekStart, previousWeek), methodology_version: methodology };
}

module.exports = {
  toUtcDate, addDays, isoWeek, weekInfo, seatChange, rate,
  buildSeatList, buildSurfaceCards, buildRegions, pickWeek,
};
