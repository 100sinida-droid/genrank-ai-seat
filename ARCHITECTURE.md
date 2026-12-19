# ARCHITECTURE — AI의 자리

## 요청 흐름

```
브라우저 (index.html + assets/app.js, 해시 라우팅)
   │  fetch /api/search?q=…  /api/brand?id=…  /api/week
   ▼
Vercel Serverless Function (api/*.js, Node 18+)          ← GENRANK_API_KEY (환경변수, 서버 전용)
   │  ① 메모리 TTL 캐시 확인 (lib/genrank.js)
   │  ② 없으면 https://www.genrank.com/api/v2/…  Authorization: Bearer <key>
   │  ③ ETag 있으면 If-None-Match → 304면 저장분 재사용
   │  ④ 응답을 Cache-Control: public, s-maxage=21600 로 반환 → Vercel 엣지 캐시
   ▼
GenRank.com API v2
```

GenRank.com API는 CORS 헤더가 없고 키를 브라우저에 두면 안 되므로, 브라우저는 오직 `/api/*`만 부릅니다.
`api/*.js`의 키 문자열은 환경변수 이름뿐이며 저장소와 응답 어디에도 값이 없습니다.

## 엔드포인트와 GenRank 호출

| 우리 API | 하는 일 | GenRank 호출 (language=ko) | 캐시 |
|---|---|---|---|
| `GET /api/search?q=` | 이름 검색 | `GET /entities/search?q=&limit=10` | 메모리 6h · CDN 10분 |
| `GET /api/brand?id=` | 자리 화면 한 번에 | `GET /entities/{id}/overview`<br>`GET /regions`<br>상위 3개 카테고리 각각 `GET /categories/{key}/rankings?limit=50`<br>`GET /categories/{key}/matrix?limit=15&pin={id}` | 메모리 6h(regions 24h) · CDN 6h |
| `GET /api/matrix?key=&entity=` | 4번째 카테고리부터 AI별 자리만 | `GET /categories/{key}/matrix?pin=` | 메모리 6h · CDN 6h |
| `GET /api/week` | 측정 주·집계 상태 | `GET /runs?weeks=2` | 메모리 60초 · CDN 60초 |

### fan-out과 한도

- 콜드 브랜드 화면 1회 = 최대 8회 GenRank 호출(overview 1 + regions 1 + 3 카테고리 × 2).
  카테고리가 1개인 브랜드는 4회.
- 개발 트랙 키 한도(분당 20 / 하루 1,000 / 한 달 10,000) 안에서: 엣지 캐시 덕에 같은 브랜드 화면을 100명이 열어도 GenRank 호출은 1번(콜드 기준)입니다.
- 카테고리별 호출은 순서대로 하되 `rankings`와 `matrix`는 한 카테고리씩 병렬로 묶어 분당 한도에 걸리지 않게 했습니다.
- 실패한 카테고리 보강은 `null`로 남기고 화면의 나머지는 그대로 보여 줍니다(부분 실패 격리).

## 변환 규칙 (lib/derive.js)

- **주차**: `week_start`(일요일, KST)과 `previous_week`. 그 주의 토요일이 속한 ISO 주 번호로 `2026-51주차`, 날짜 범위 `12.13(일) ~ 12.19(토)`.
- **변동**: `rank < previous_rank` ▲, `>` ▼, `=` 동일, `previous_rank == null` → NEW.
- **AI별 자리**: `matrix.surfaces[]` 순서와 같은 `rows[pin].cells[]`의 `mentions / trials` (0~1). `best`/`worst`는 그 비율의 최대·최소.
- **지역**: `overview.regions[].region_id` → `GET /regions`의 `name_ko`. `/regions`가 실패하면 `region_slug`를 그대로 씁니다.
- **측정 주**: ranking 응답의 `week_start` → 없으면 `runs`(national·ko 최신) → 없으면 `trend`의 마지막 점.

## 오류 변환 (lib/genrank.js)

| GenRank 응답 | 우리 API | 화면 |
|---|---|---|
| 400 `VALIDATION_ERROR` | 400, 같은 코드 | 입력 안내 |
| 401 / 403 | 502 `GENRANK_AUTH` | "GenRank API 연결에 문제가 있어요" |
| 404 / 410 | 404 `NOT_FOUND` / `GONE` | "자리를 찾지 못했어요" |
| 429 `RATE_LIMITED` / `QUOTA_EXCEEDED` | 429, `retryAfter` 그대로 | 대기 시간 안내 + 다시 시도 |
| 503 `UNAVAILABLE` | 503 `UNAVAILABLE` | 잠시 뒤 다시 시도 |
| 시간 초과(8초) | 504 `UPSTREAM_TIMEOUT` | 잠시 뒤 다시 시도 |
| 429·5xx인데 저장분 있음 | 200 + `X-Cache: STALE` | 마지막 정상 응답 표시 |

## 데모 모드

`GENRANK_API_KEY`가 없으면 `lib/source.js`가 `lib/demo.js`로 갈라집니다. 데모 데이터는 GenRank 응답과 **같은 모양**이라 `api/*.js`와 `lib/derive.js`는 라이브와 같은 코드를 그대로 탑니다.
모든 응답에 `demo: true`가 붙고, 화면 상단에 "데모 데이터" 배지가 뜹니다. 키를 넣으면 그 즉시 라이브 경로만 사용합니다.
