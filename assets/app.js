/* AI의 자리 — frontend (vanilla JS, no build step, no external libraries) */
(() => {
  'use strict';

  const main = document.getElementById('main');
  const weekChip = document.getElementById('weekChip');
  const toastEl = document.getElementById('toast');

  const EXAMPLES = ['맘스터치', '컴포즈커피', '넷플릭스'];
  const SOURCE_TYPES = {
    portal: '포털', social: '소셜', community: '커뮤니티', directory: '디렉터리', shopping: '쇼핑',
    media: '미디어', reference: '사전·백과', public: '공공', other: '기타',
  };

  const state = {
    loadingToken: 0,
    weekLoaded: false,
    weekInfo: null,
    weekRun: null,
    weekDemo: false,
    brand: null,
    categoryIndex: 0,
  };

  /* ------------------------------------------------------------------ utils */

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function fmtInt(n) {
    return n == null || Number.isNaN(Number(n)) ? '–' : Number(n).toLocaleString('ko-KR');
  }

  function fmtScore(n) {
    return n == null || Number.isNaN(Number(n)) ? '–' : Number(n).toLocaleString('ko-KR', { maximumFractionDigits: 1 });
  }

  // API rates are fractions (0..1); tolerate a 0..100 answer too.
  function pct(value) {
    if (value == null || Number.isNaN(Number(value))) return null;
    const v = Number(value);
    return Math.round(v <= 1 ? v * 100 : v);
  }

  function fmtPct(value) {
    const p = pct(value);
    return p == null ? '–' : `${p}%`;
  }

  function md(dateStr) {
    const parts = String(dateStr || '').split('-');
    if (parts.length < 3) return String(dateStr || '');
    return `${Number(parts[1])}.${Number(parts[2])}`;
  }

  let toastTimer = null;
  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  /* -------------------------------------------------------------------- api */

  async function apiGet(path, params, options = {}) {
    const url = new URL(path, location.origin);
    for (const [key, value] of Object.entries(params || {})) {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs || 20000);
    let response;
    try {
      response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    } catch (error) {
      clearTimeout(timer);
      if (error && error.name === 'AbortError') {
        throw Object.assign(new Error('응답이 너무 오래 걸리고 있어요. 잠시 뒤에 다시 시도해 주세요.'), { code: 'CLIENT_TIMEOUT' });
      }
      throw Object.assign(new Error('인터넷 연결을 확인하고 다시 시도해 주세요.'), { code: 'NETWORK' });
    }
    clearTimeout(timer);

    let body = null;
    try { body = await response.json(); } catch (_) { body = null; }
    if (!response.ok || !body || body.ok === false) {
      const err = new Error((body && body.error) || '요청을 처리하지 못했어요.');
      err.code = body && body.code;
      err.status = response.status;
      err.retryAfter = body && body.retryAfter;
      throw err;
    }
    return body;
  }

  async function ensureWeek() {
    if (state.weekLoaded) return state.weekInfo;
    state.weekLoaded = true;
    try {
      const data = await apiGet('/api/week', null, { timeoutMs: 10000 });
      state.weekInfo = data.week || null;
      state.weekRun = data.run || null;
      state.weekDemo = Boolean(data.demo);
      if (state.weekInfo && weekChip) {
        const running = state.weekRun && state.weekRun.status && state.weekRun.status !== 'completed';
        weekChip.hidden = false;
        weekChip.textContent = `${state.weekInfo.label}${running ? ' 집계 중' : ' 기준'}`;
        weekChip.title = `측정 주 ${state.weekInfo.week_start} 시작 (${state.weekInfo.range}) · 출처: GenRank.com`;
      }
    } catch (_) {
      weekChip.hidden = true;
    }
    return state.weekInfo;
  }

  function demoBanner() {
    return `<div class="demo-banner" role="note"><strong>데모 데이터</strong>로 보여 드리고 있어요. 지금은 GenRank.com API 키가 연결되지 않아, 실제 응답이 아닌 예시 숫자입니다.</div>`;
  }

  /* ----------------------------------------------------------------- router */

  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [pathPart, queryPart] = raw.split('?');
    let segments = [];
    try {
      segments = pathPart.split('/').filter(Boolean).map(decodeURIComponent);
    } catch (_) {
      segments = pathPart.split('/').filter(Boolean);
    }
    return { segments, params: new URLSearchParams(queryPart || '') };
  }

  function goSearch(query) {
    const q = String(query || '').trim();
    if (q.length < 2) {
      showToast('두 글자 이상 적어 주세요.');
      const input = document.getElementById('q');
      if (input) input.focus();
      return;
    }
    const target = `#/search?q=${encodeURIComponent(q)}`;
    if (location.hash === target) route();
    else location.hash = target;
  }

  function route() {
    const { segments, params } = parseHash();
    const token = ++state.loadingToken;
    window.scrollTo(0, 0);
    if (segments.length === 0) { renderHome(token); return; }
    if (segments[0] === 'search') { renderSearch(params.get('q') || '', token); return; }
    if (segments[0] === 'brand' && segments[1]) { renderBrand(segments[1], token); return; }
    renderNotFound();
  }

  /* ------------------------------------------------------------------ home */

  const STEPS = [
    { n: '1', title: '이름으로 찾기', body: '브랜드·가게·기관 이름을 넣으면 GenRank.com 색인에서 같은 이름을 찾아 줍니다.' },
    { n: '2', title: '이번 주 자리 확인', body: '카테고리별 순위와 지난주보다 오르내렸는지, 이번 주 새로 올라왔는지 알려 줍니다.' },
    { n: '3', title: 'AI별 자리 비교', body: 'ChatGPT·네이버 AI·Claude·Gemini·구글 AI 중 어느 AI가 우리를 더 자주 부르는지 비교합니다.' },
  ];

  function bindSearchForm() {
    const form = document.getElementById('searchForm');
    if (!form) return;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      goSearch(form.querySelector('input').value);
    });
    main.querySelectorAll('[data-example]').forEach((chip) => {
      chip.addEventListener('click', () => goSearch(chip.dataset.example));
    });
  }

  function renderHome() {
    main.innerHTML = `
      <section class="hero">
        <p class="eyebrow">GenRank.com 데이터로 만든 AI 추천 좌석표</p>
        <h1>AI가 우리 가게를<br>부르는 <em>자리</em>는<br>몇 번째일까?</h1>
        <p class="lede">ChatGPT · 네이버 AI · Claude · Gemini · 구글 AI는 같은 질문에도 서로 다른 이름을 부릅니다. 브랜드·가게 이름을 넣고, 이번 주 AI 추천에서 우리가 앉은 자리를 확인해 보세요.</p>
        <form class="search" id="searchForm" role="search" autocomplete="off">
          <input id="q" name="q" type="search" placeholder="브랜드·가게 이름 (예: 맘스터치)" maxlength="100" enterkeyhint="search" aria-label="브랜드·가게 이름" autofocus>
          <button type="submit">자리 찾기</button>
        </form>
        <div class="chips"><span>예시</span>${EXAMPLES.map((x) => `<button type="button" class="chip" data-example="${esc(x)}">${esc(x)}</button>`).join('')}</div>
        <p class="hero-note" id="homeWeekNote"></p>
      </section>
      <section class="how" aria-labelledby="howTitle">
        <h2 id="howTitle">이렇게 보여 줘요</h2>
        ${STEPS.map((s) => `<article class="step"><span class="step-num" aria-hidden="true">${s.n}</span><h3>${esc(s.title)}</h3><p>${esc(s.body)}</p></article>`).join('')}
      </section>`;
    bindSearchForm();
    ensureWeek().then((week) => {
      const note = document.getElementById('homeWeekNote');
      if (!note || !week) return;
      const running = state.weekRun && state.weekRun.status && state.weekRun.status !== 'completed';
      note.textContent = `측정 주: ${week.label} (${week.range})${running ? ' · 이번 주 집계 중' : ''} · 출처: GenRank.com`;
    });
  }

  /* ---------------------------------------------------------------- search */

  function skeletonBlock(lines = 4) {
    const widths = ['w-60', 'w-80', 'w-40'];
    return `<p class="loading-label" role="status">불러오는 중…</p>
      <div class="skeleton" style="padding:16px">${Array.from({ length: lines }, (_, i) => `<div class="sk-line ${widths[i % widths.length]}"></div>`).join('')}</div>`;
  }

  async function renderSearch(query, token) {
    const q = String(query || '').trim();
    main.innerHTML = `
      <a class="back" href="#/">← 처음으로</a>
      <section class="search-head"><h1>‘${esc(q)}’ 검색 결과</h1><p>GenRank.com 색인에서 이름을 찾고 있어요…</p></section>
      ${skeletonBlock(4)}`;
    if (q.length < 2) {
      if (token !== state.loadingToken) return;
      main.innerHTML = `<a class="back" href="#/">← 처음으로</a>${emptySearch(q)}`;
      bindSearchForm();
      return;
    }
    try {
      const data = await apiGet('/api/search', { q });
      if (token !== state.loadingToken) return;
      renderSearchResults(q, data);
    } catch (error) {
      if (token !== state.loadingToken) return;
      renderError(error, () => renderSearch(q, token));
    }
  }

  function emptySearch(q) {
    return `<div class="card empty">
      <div class="empty-icon" aria-hidden="true">🪑</div>
      <h2>${q ? `‘${esc(q)}’의 자리를 찾지 못했어요` : '찾을 이름을 적어 주세요'}</h2>
      <p>GenRank.com 색인에 이 이름이 없어요. 이름을 더 짧게 바꾸거나 한글 브랜드명으로 다시 찾아보세요.</p>
      <form class="search" id="searchForm" role="search" autocomplete="off">
        <input id="q" name="q" type="search" placeholder="브랜드·가게 이름" maxlength="100" enterkeyhint="search" aria-label="브랜드·가게 이름" value="${esc(q)}">
        <button type="submit">다시 찾기</button>
      </form>
      <div class="chips" style="justify-content:center"><span>예시</span>${EXAMPLES.map((x) => `<button type="button" class="chip" data-example="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    </div>`;
  }

  function renderSearchResults(q, data) {
    const entities = data.entities || [];
    if (!entities.length) {
      main.innerHTML = `<a class="back" href="#/">← 처음으로</a>${data.demo ? demoBanner() : ''}${emptySearch(q)}`;
      bindSearchForm();
      return;
    }
    const items = entities.map((entity) => {
      const summary = entity.score_summary || {};
      const rate = pct(summary.inclusion_rate_4w);
      const cats = (entity.categories || []).map((c) => c.name).join(' · ');
      return `<li>
        <a class="result" href="#/brand/${encodeURIComponent(entity.slug)}">
          <span class="result-arrow" aria-hidden="true">→</span>
          <span class="result-top"><span class="result-name">${esc(entity.name)}</span>${entity.type ? `<span class="tag">${esc(entity.type)}</span>` : ''}</span>
          ${cats ? `<p class="result-cats">${esc(cats)}</p>` : ''}
          <p class="result-meta">최근 4주 ${fmtInt(summary.trials_4w)}회 답변 중 ${fmtInt(summary.mentions_4w)}회 이름이 나왔어요 · 포함률 ${fmtPct(summary.inclusion_rate_4w)}</p>
          ${rate == null ? '' : `<div class="mini-bar" aria-hidden="true"><span style="width:${Math.max(0, Math.min(100, rate))}%"></span></div>`}
        </a>
      </li>`;
    }).join('');
    main.innerHTML = `
      <a class="back" href="#/">← 처음으로</a>
      ${data.demo ? demoBanner() : ''}
      <section class="search-head">
        <h1>‘${esc(q)}’ 검색 결과 <span class="count" style="font-size:14px;color:var(--muted-2)">${entities.length}개</span></h1>
        <p>이름을 누르면 이번 주 AI 추천에서의 자리를 보여 드려요.</p>
      </section>
      <ul class="results">${items}</ul>
      <div class="share-row"><a class="btn btn-ghost" href="#/">다른 이름 찾기</a></div>`;
  }

  /* ----------------------------------------------------------------- brand */

  async function renderBrand(slug, token) {
    state.brand = null;
    state.categoryIndex = 0;
    main.innerHTML = `
      <p class="loading-label" role="status">‘${esc(slug)}’의 자리를 찾고 있어요…</p>
      <div class="skeleton" style="height:140px"></div>
      <div class="skeleton" style="height:230px;margin-top:12px"></div>
      <div class="skeleton" style="height:190px;margin-top:12px"></div>`;
    try {
      const data = await apiGet('/api/brand', { id: slug });
      if (token !== state.loadingToken) return;
      state.brand = data;
      state.categoryIndex = 0;
      renderBrandPage();
    } catch (error) {
      if (token !== state.loadingToken) return;
      if (error.status === 404 || error.code === 'NOT_FOUND' || error.code === 'GONE') {
        renderBrandNotFound(slug, token);
        return;
      }
      renderError(error, () => renderBrand(slug, ++state.loadingToken));
    }
  }

  function renderBrandNotFound(slug, token) {
    main.innerHTML = `<a class="back" href="#/">← 처음으로</a>
      <div class="card empty"><div class="empty-icon" aria-hidden="true">🪑</div>
        <h2>‘${esc(slug)}’의 자리를 찾지 못했어요</h2>
        <p>GenRank.com 색인에서 이 이름을 찾을 수 없어요. 이름이 바뀌었거나 아직 색인에 없을 수 있어요.</p>
        <div class="share-row" style="justify-content:center"><a class="btn" href="#/search?q=${encodeURIComponent(slug)}">이 이름으로 검색하기</a><a class="btn btn-ghost" href="#/">처음으로</a></div>
      </div>`;
  }

  function seatClass(rank) {
    if (rank === 1) return 'gold';
    if (rank === 2) return 'silver';
    if (rank === 3) return 'bronze';
    return '';
  }

  function deltaHtml(c) {
    const change = c.change;
    if (!change) return `<span class="delta unknown">지난주 대비 변동 정보를 불러오지 못했어요</span>`;
    if (change.direction === 'up') return `<span class="delta up">▲ ${change.amount}계단 상승 · 지난주 ${c.previous_rank}번 자리</span>`;
    if (change.direction === 'down') return `<span class="delta down">▼ ${change.amount}계단 하락 · 지난주 ${c.previous_rank}번 자리</span>`;
    if (change.direction === 'new') return `<span class="delta new">✦ 이번 주 새로 진입</span>`;
    if (change.direction === 'same') return `<span class="delta same">– 지난주와 같은 자리</span>`;
    return `<span class="delta unknown">${esc(change.text || '변동 정보 없음')}</span>`;
  }

  function sparkline(points) {
    const w = 112, h = 40, pad = 6;
    const ranks = points.map((p) => p.rank);
    const max = Math.max(...ranks), min = Math.min(...ranks);
    const span = Math.max(1, max - min);
    const step = (w - pad * 2) / Math.max(1, points.length - 1);
    const coords = points.map((p, i) => [pad + i * step, pad + ((p.rank - min) / span) * (h - pad * 2)]);
    const d = coords.map((c, i) => `${i ? 'L' : 'M'}${c[0].toFixed(1)} ${c[1].toFixed(1)}`).join(' ');
    const last = coords[coords.length - 1];
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="최근 ${points.length}주 순위 추이: ${ranks.join('위, ')}위">
      <path d="${d}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      ${coords.slice(0, -1).map((c) => `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="3" fill="currentColor"/>`).join('')}
      <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="5" fill="var(--gold)" stroke="#0c111c" stroke-width="2"/>
    </svg>`;
  }

  function trendBox(points) {
    if (!points || points.length < 2) return '';
    const ranks = points.map((p) => p.rank).join(' → ');
    return `<div class="trend-box">
      ${sparkline(points)}
      <div>
        <p class="trend-caption">최근 ${points.length}주 자리 (${points.map((p) => md(p.week_start)).join(' · ')})</p>
        <p class="trend-ranks">${esc(ranks)}</p>
      </div>
    </div>`;
  }

  function chgSymbol(change) {
    if (!change) return '';
    if (change.direction === 'up') return `▲${change.amount}`;
    if (change.direction === 'down') return `▼${change.amount}`;
    if (change.direction === 'new') return 'NEW';
    if (change.direction === 'same') return '–';
    return '';
  }

  function renderAiSeats(c) {
    const m = c.matrix;
    if (!m || !m.surfaces || !m.surfaces.length) {
      return `<section class="section" aria-labelledby="aiTitle">
        <h2 id="aiTitle">AI별 자리</h2>
        <p class="section-sub">이 카테고리의 AI 서비스별 자료를 지금 불러오지 못했어요. 잠시 뒤 다시 열어 보세요.</p>
      </section>`;
    }
    const rows = m.surfaces.map((s) => {
      const p = pct(s.rate);
      const width = p == null ? 0 : Math.max(0, Math.min(100, p));
      return `<div class="ai-row" title="${esc(s.name)} · ${s.role === 'scored' ? '순위에 반영' : '관찰용'}${s.weight != null ? ` · 가중치 ${Math.round(Number(s.weight) * 100)}%` : ''}">
        <span class="ai-name">${esc(s.name)}</span>
        <span class="ai-bar" role="img" aria-label="${esc(s.name)}: 답변 ${fmtInt(s.trials)}회 중 ${fmtInt(s.mentions)}회 언급"><span style="width:${width}%"></span></span>
        <span class="ai-val">${fmtPct(s.rate)}</span>
        <span class="ai-sub">${fmtInt(s.mentions)}/${fmtInt(s.trials)}회 답변</span>
      </div>`;
    }).join('');
    let verdict = '';
    if (m.best && m.worst && m.best.name !== m.worst.name) {
      verdict = `<p class="ai-verdict">가장 자주 우리를 부르는 AI는 <strong>${esc(m.best.name)} (${fmtPct(m.best.rate)})</strong>, 가장 드문 AI는 <strong>${esc(m.worst.name)} (${fmtPct(m.worst.rate)})</strong>예요. 같은 질문에도 AI마다 추천하는 이름이 다릅니다.</p>`;
    }
    const window = m.window && m.window.from_week ? `최근 4주 (${md(m.window.from_week)} ~ ${md(m.window.to_week)})` : '최근 4주';
    return `<section class="section" aria-labelledby="aiTitle">
      <h2 id="aiTitle">AI별 자리 <span class="count">${esc(window)} · 답변에 이름이 나온 비율</span></h2>
      <p class="section-sub">GenRank.com이 이 카테고리 질문을 AI 서비스마다 물었을 때, 답변에 우리 브랜드를 넣은 비율이에요.</p>
      <div class="card ai-card">${rows}${verdict}</div>
    </section>`;
  }

  function renderSeatList(c) {
    if (!c.rankings || !c.rankings.length) return '';
    const rows = c.rankings.map((r) => {
      const cls = r.rank === 1 ? 'top1' : r.rank === 2 ? 'top2' : r.rank === 3 ? 'top3' : '';
      const chg = r.change ? `<span class="chg ${r.change.direction}" aria-label="${esc(r.change.text)}">${chgSymbol(r.change)}</span>` : '';
      const name = r.is_me ? `<strong>${esc(r.name)}</strong> <span class="tag">우리</span>` : esc(r.name);
      return `<li class="seat-row ${cls} ${r.is_me ? 'me' : ''} ${r.beyond_top ? 'beyond' : ''}">
        <span class="num" aria-label="${r.rank}위">${r.rank}</span>
        <span class="who">${name}</span>
        ${chg}
      </li>`;
    }).join('');
    return `<section class="section" aria-labelledby="seatListTitle">
      <h2 id="seatListTitle">${esc(c.name)} 좌석표 <span class="count">상위 ${Math.min(8, c.rankings.length)}자리</span></h2>
      <div class="card" style="padding:8px 6px"><ol class="seat-list" style="margin:0;padding:0;list-style:none">${rows}</ol></div>
      <p class="note">GenRank.com 순위(전체 ${fmtInt(c.total)}개 브랜드)를 그대로 옮겼어요. ▲▼는 지난주 대비 자리 변동입니다.</p>
    </section>`;
  }

  function renderCategoryPanel() {
    const b = state.brand;
    const host = document.getElementById('catPanel');
    const c = b && b.categories && b.categories[state.categoryIndex];
    if (!host || !c) return;

    const total = fmtInt(c.total);
    const seatWord = c.rank === 1 ? ' · 이 카테고리의 첫 번째 자리' : '';
    host.innerHTML = `
      <section class="seat-hero card" aria-label="${esc(c.name)} 자리 요약">
        <div class="seat-badge ${seatClass(c.rank)}" aria-hidden="true">
          <span><span class="seat-num">${c.rank != null ? c.rank : '–'}</span><span class="seat-word">번 자리</span></span>
        </div>
        <div class="seat-main">
          <h2>${esc(c.name)}</h2>
          <p class="seat-total">전체 ${total}개 브랜드 중${seatWord}</p>
          ${deltaHtml(c)}
        </div>
        <dl class="kpis">
          <div><dt>GenRank 점수</dt><dd>${fmtScore(c.score)}</dd></div>
          <div><dt>4주 언급</dt><dd>${fmtInt(c.mentions_4w)}<small>회</small></dd></div>
          <div><dt>질문 수</dt><dd>${fmtInt(c.questions)}<small>개</small></dd></div>
        </dl>
        ${trendBox(c.trend)}
      </section>
      ${renderAiSeats(c)}
      ${renderSeatList(c)}`;
  }

  function renderEntityWide(b) {
    const name = b.entity.name;
    let html = '';

    if (b.questions && b.questions.length) {
      html += `<section class="section" aria-labelledby="qTitle">
        <h2 id="qTitle">AI에게 이런 질문을 받았어요 <span class="count">최근 4주 포함률 상위 ${b.questions.length}개</span></h2>
        <p class="section-sub">GenRank.com이 실제로 AI에 보낸 질문 중, 답변에 ${esc(name)}을(를) 넣은 질문이에요.</p>
        <ul class="q-list">${b.questions.map((q) => `<li class="q-item">
          <p class="q-text">${esc(q.text)}</p>
          <div class="q-meta">
            <span>답변 포함률 <b>${fmtPct(q.inclusion_rate_4w)}</b></span>
            ${q.mean_rank != null ? `<span>평균 <b>${Number(q.mean_rank).toFixed(1)}위</b></span>` : ''}
            ${q.status === 'retired' ? '<span>종료된 질문</span>' : ''}
          </div></li>`).join('')}</ul>
      </section>`;
    }

    if (b.regions && b.regions.length) {
      html += `<section class="section" aria-labelledby="rTitle">
        <h2 id="rTitle">동네에서의 자리 <span class="count">지역별</span></h2>
        <p class="section-sub">같은 카테고리 질문을 지역 단위로 물었을 때의 순위예요.</p>
        <ul class="pill-list">${b.regions.map((r) => `<li class="pill ${r.rank === 1 ? 'rank1' : ''}">
          <span>${esc(r.name)}</span><b>${esc(r.rank)}위</b><span class="sub">${esc(r.category_name || '')}</span>
        </li>`).join('')}</ul>
      </section>`;
    }

    if (b.co_mentions && b.co_mentions.length) {
      html += `<section class="section" aria-labelledby="coTitle">
        <h2 id="coTitle">함께 불리는 브랜드 <span class="count">최근 4주 같이 언급된 횟수</span></h2>
        <p class="section-sub">AI가 ${esc(name)}을(를) 답에 넣을 때, 같은 답변에 자주 등장한 브랜드예요.</p>
        <ul class="pill-list">${b.co_mentions.map((c) => `<li class="pill">
          <span>${esc(c.name)}</span><b>${fmtInt(c.answers)}회</b>
        </li>`).join('')}</ul>
      </section>`;
    }

    if (b.sources && b.sources.length) {
      html += `<section class="section" aria-labelledby="sTitle">
        <h2 id="sTitle">AI가 인용한 출처 <span class="count">우리를 부른 답변에 인용된 도메인</span></h2>
        <p class="section-sub">AI가 ${esc(name)}을(를) 추천하며 함께 링크한 웹사이트예요.</p>
        <ul class="card src-list" style="padding:14px 16px">${b.sources.map((s) => `<li class="src-item">
          <span class="src-domain" title="${esc(s.domain)}">${esc(s.domain)}</span>
          <span class="src-type">${esc(SOURCE_TYPES[s.type] || s.type || '기타')}</span>
          <span class="src-count">${fmtInt(s.answers)}회</span>
        </li>`).join('')}</ul>
      </section>`;
    }

    return html;
  }

  function attribution(b) {
    const w = b.week;
    const weekText = w ? `${w.label} (${w.week_start} 시작${w.previous_week ? `, 지난주 ${w.previous_week}` : ''})` : '';
    const method = w && w.methodology_version ? ` · 방법론 v${esc(w.methodology_version)}` : '';
    return `<div class="attrib">
      <strong>출처: GenRank.com</strong>${weekText ? ` · 측정 주 ${esc(weekText)}` : ''}${method}<br>
      GenRank.com API v2 응답의 숫자와 순위를 가공하지 않고 그대로 보여 줍니다. 점수는 같은 카테고리·같은 주 안에서만 비교하세요.
      ${b.demo ? ' <br><em>지금 화면은 데모 데이터입니다.</em>' : ''}
    </div>`;
  }

  function shareText() {
    const b = state.brand;
    if (!b) return '';
    const e = b.entity;
    const c = b.categories && b.categories[state.categoryIndex];
    const link = `${location.origin}/#/brand/${encodeURIComponent(e.slug)}`;
    if (!c) return `[AI의 자리] ${e.name} — 아직 GenRank.com AI 추천 순위에 오른 카테고리가 없어요. 출처: GenRank.com · ${link}`;
    const parts = [`[AI의 자리] ${e.name} · ${c.name} ${c.rank}번 자리${c.total ? ` (전체 ${c.total}개 중)` : ''}`];
    if (c.change && c.change.text) parts.push(c.change.text);
    if (c.matrix && c.matrix.best && c.matrix.worst) parts.push(`AI별 답변 포함률 ${fmtPct(c.matrix.best.rate)}(${c.matrix.best.name}) ~ ${fmtPct(c.matrix.worst.rate)}(${c.matrix.worst.name})`);
    parts.push(`출처: GenRank.com${b.week ? ` (${b.week.label})` : ''}`);
    parts.push(link);
    return parts.join(' · ');
  }

  async function copyShare() {
    const text = shareText();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      showToast('자리 요약을 복사했어요.');
    } catch (_) {
      showToast('복사에 실패했어요. 화면의 내용을 길게 눌러 복사해 주세요.');
    }
  }

  function renderBrandPage() {
    const b = state.brand;
    const e = b.entity;
    const cats = b.categories || [];
    const summary = e.score_summary || {};
    const hasSummary = summary.trials_4w != null;

    main.innerHTML = `
      <a class="back" href="#/search?q=${encodeURIComponent(e.name)}">← ‘${esc(e.name)}’ 검색 결과</a>
      ${b.demo ? demoBanner() : ''}
      <section class="brand-head">
        <p class="eyebrow">AI 추천 자리</p>
        <h1>${esc(e.name)}</h1>
        <p class="brand-sub">${cats.length ? `${cats.length}개 카테고리에서 이름이 불렸어요` : '아직 이름이 불린 카테고리가 없어요'}${hasSummary ? ` · 최근 4주 ${fmtInt(summary.trials_4w)}회 답변 중 ${fmtInt(summary.mentions_4w)}회 언급 (${fmtPct(summary.inclusion_rate_4w)})` : ''}</p>
        ${e.description ? `<p class="brand-desc">${esc(e.description)}</p>` : ''}
      </section>
      ${cats.length ? `
        <div class="tabs" role="tablist" aria-label="카테고리 선택">
          ${cats.map((c, i) => `<button class="tab" role="tab" type="button" data-cat="${i}" id="tab-${i}" aria-selected="${i === 0}" aria-controls="catPanel">${esc(c.name)}${c.rank != null ? ` · ${c.rank}번 자리` : ''}</button>`).join('')}
        </div>
        <div id="catPanel" role="tabpanel" aria-labelledby="tab-0"></div>` : `
        <div class="card empty">
          <div class="empty-icon" aria-hidden="true">🪑</div>
          <h2>아직 AI 추천에 자리가 없어요</h2>
          <p>이번 주 GenRank.com 색인에서 ‘${esc(e.name)}’이(가) 순위에 오른 카테고리를 찾지 못했어요. 한 번 답변에 이름이 나오면 다음 주 순위에 오를 수 있어요.</p>
        </div>`}
      ${renderEntityWide(b)}
      ${attribution(b)}
      <div class="share-row">
        <button class="btn btn-ghost" id="shareBtn" type="button">📋 자리 요약 복사</button>
        ${cats.length ? `<a class="btn btn-ghost" href="https://www.genrank.com/ko-kr/c/${encodeURIComponent(cats[state.categoryIndex].key)}" target="_blank" rel="noopener noreferrer">GenRank.com에서 원본 순위 보기 ↗</a>` : ''}
      </div>`;

    if (cats.length) {
      renderCategoryPanel();
      main.querySelectorAll('.tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.categoryIndex = Number(btn.dataset.cat);
          main.querySelectorAll('.tab').forEach((b2) => b2.setAttribute('aria-selected', String(b2 === btn)));
          const panel = document.getElementById('catPanel');
          if (panel) panel.setAttribute('aria-labelledby', btn.id);
          renderCategoryPanel();
        });
      });
    }
    const shareBtn = document.getElementById('shareBtn');
    if (shareBtn) shareBtn.addEventListener('click', copyShare);
  }

  /* ----------------------------------------------------------------- error */

  function renderError(error, retry) {
    const code = error && error.code;
    let title = '자리를 불러오지 못했어요';
    let message = (error && error.message) || '잠시 뒤에 다시 시도해 주세요.';
    if (code === 'QUOTA_EXCEEDED' || code === 'RATE_LIMITED') title = '지금은 요청이 잠시 몰렸어요';
    if (code === 'UNAVAILABLE' || code === 'UPSTREAM_TIMEOUT' || code === 'CLIENT_TIMEOUT') title = 'GenRank.com이 잠시 응답하지 않아요';
    if (code === 'GENRANK_AUTH') title = 'GenRank API 연결에 문제가 있어요';
    main.innerHTML = `<div class="card error-panel" role="alert">
      <div class="error-icon" aria-hidden="true">🪑</div>
      <h2>${esc(title)}</h2>
      <p>${esc(message)}</p>
      ${error && error.retryAfter ? `<p>약 ${esc(error.retryAfter)}초 뒤에 다시 시도해 주세요.</p>` : ''}
      <button class="btn" type="button" id="retryBtn">다시 시도</button>
    </div>`;
    const btn = document.getElementById('retryBtn');
    if (btn) btn.addEventListener('click', retry);
  }

  function renderNotFound() {
    main.innerHTML = `<div class="card empty"><div class="empty-icon" aria-hidden="true">🪑</div>
      <h2>페이지를 찾지 못했어요</h2><p>주소가 바뀌었을 수 있어요. 처음 화면에서 브랜드 이름으로 다시 찾아보세요.</p>
      <div class="share-row" style="justify-content:center"><a class="btn" href="#/">처음으로</a></div></div>`;
  }

  /* ------------------------------------------------------------------ boot */

  window.addEventListener('hashchange', route);
  ensureWeek();
  route();
})();
