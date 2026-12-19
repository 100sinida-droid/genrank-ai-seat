'use strict';

/**
 * GET /api/week
 * The measured week shown in the header: GenRank /runs?language=ko (national).
 * -> { week: { week_start, label: "2026-51주차", range: "12.13(일) ~ 12.19(토)" }, run: { status, ... } }
 */

const { get, isDemo, TTL } = require('../lib/source');
const { sendJson, sendError, setCache } = require('../lib/http');
const D = require('../lib/derive');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'GET 요청만 받습니다.' });
  }
  try {
    const { data } = await get('/runs', { language: 'ko', weeks: 2 }, { ttlMs: TTL.week });
    const runs = (data.runs || [])
      .filter((run) => run && run.week_start && (!run.scope || run.scope === 'national') && (!run.language || run.language === 'ko'))
      .sort((a, b) => String(b.week_start).localeCompare(String(a.week_start)));
    const latest = runs[0] || null;
    if (!latest) {
      setCache(res, 0);
      return sendJson(res, 200, { ok: true, demo: isDemo(), source: 'GenRank.com', week: null, run: null });
    }
    const week = D.weekInfo(latest.week_start, runs[1] ? runs[1].week_start : null);
    setCache(res, 60);
    sendJson(res, 200, {
      ok: true,
      demo: isDemo(),
      source: 'GenRank.com',
      week,
      run: {
        week_start: latest.week_start,
        status: latest.status || null,
        questions_total: latest.questions_total ?? null,
        questions_completed: latest.questions_completed ?? null,
        completed_at: latest.completed_at || null,
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};
