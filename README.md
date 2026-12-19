# AI의 자리 (AI Seat)

> **누가 언제 왜 여나** — 자영업자·브랜드 담당자가 새 측정 주가 시작되는 일요일 아침(또는 캠페인·신제품을 준비할 때), "ChatGPT·네이버 AI·클로드·제미나이·구글 AI가 우리 브랜드를 추천하고 있는지, 몇 번째 자리에 앉혔는지"를 확인하러 여는 모바일 웹앱입니다. 지금은 6개 AI 서비스에 같은 질문을 하나씩 직접 던져 답을 비교하거나, 매주 바뀌는 순위 페이지를 캡처해 두는 방식인데, **「AI의 자리」는 브랜드 이름 하나로 카테고리별 자리(순위)와 지난주 대비 변동, AI 서비스별로 우리를 부르는 비율, 우리를 부르는 질문·동네 순위·함께 언급되는 브랜드·인용 출처를 한 화면에 모아 보여 줍니다.**

- **배포 주소**: https://genrank-ai-seat.vercel.app
- **트랙**: 개발 트랙 (GenRank.com 개발·영상 공모전 2027)
- **로그인·시험 계정**: 없음. 모든 화면이 로그인 없이 열립니다.

---

## 1. 화면에서 무엇을 보나요

| 화면 | 내용 |
|---|---|
| 첫 화면 `#/` | 브랜드·가게 이름 검색창, 예시 칩, 이번 측정 주(예: `2026-51주차 · 12.13(일) ~ 12.19(토)`) |
| 검색 결과 `#/search?q=…` | GenRank.com 색인에서 찾은 이름 목록 — 카테고리, 4주 포함률 |
| 자리 화면 `#/brand/<이름>` | 아래 6가지를 한 화면에 |

1. **자리(순위)** — 카테고리별 순위·전체 브랜드 수·GenRank 점수, 지난주 대비 변동(▲▼·NEW·동일), 최근 4주 자리 추이 그래프
2. **AI별 자리** — ChatGPT · 네이버 AI 브리핑 · 네이버 AI탭 · Claude · Gemini · 구글 AI 개요가 이 카테고리 질문에 답할 때 우리 브랜드를 답에 넣은 비율 (`24/28회` 처럼 분자·분모를 함께 표시), 가장 자주/가장 드물게 부르는 AI
3. **카테고리 좌석표** — 해당 카테고리 상위 8개 자리와 각 브랜드의 지난주 대비 변동
4. **AI에게 이런 질문을 받았어요** — 실제 질문 문구와 4주 포함률·평균 순위
5. **동네에서의 자리** — 지역(시군구)별 순위
6. **함께 불리는 브랜드 · AI가 인용한 출처** — 같이 언급된 브랜드, 답변에 인용된 도메인

모든 화면 하단에 **`출처: GenRank.com`**, 측정 주, 방법론 버전을 적습니다. 「자리 요약 복사」 버튼은 출처가 들어간 한 줄 요약을 만들어 줍니다.

## 2. GenRank.com 데이터를 어떻게 쓰나요

화면의 숫자와 순위는 **GenRank.com API v2 응답을 그대로** 옮깁니다. 가공하거나 다시 계산하지 않으며, %는 API가 준 counts(mentions ÷ trials)로 나눈 값인데 분자·분모를 화면에 함께 적습니다.

| 화면 요소 | API 응답 필드 | 엔드포인트 |
|---|---|---|
| 카테고리별 자리(순위)·전체 수·점수 | `categories[].rank`, `total`, `score`, `mentions_4w`, `questions` | `GET /entities/{id}/overview` |
| 지난주 대비 변동 ▲▼·NEW | `rankings[].previous_rank` | `GET /categories/{key}/rankings` |
| 최근 4주 자리 추이 | `trend[].points[].rank` | `GET /entities/{id}/overview` |
| **AI 서비스별 자리** (언급률) | `matrix.rows[].cells[]` 의 `mentions`/`trials`, `surfaces[]` | `GET /categories/{key}/matrix?pin={id}` |
| 카테고리 좌석표(상위 8) | `rankings[]` | `GET /categories/{key}/rankings` |
| AI에게 받은 질문 상위 | `questions[]` (`text`, `inclusion_rate_4w`, `mean_rank`) | `GET /entities/{id}/overview` |
| 동네에서의 자리 | `regions[]` + `regions[].name_ko` | `GET /entities/{id}/overview`, `GET /regions` |
| 함께 불리는 브랜드 | `co_mentions[]` | `GET /entities/{id}/overview` |
| AI가 인용한 출처 | `sources[]` (`domain`, `type`, `answers`) | `GET /entities/{id}/overview` |
| 측정 주·방법론·집계 상태 | `week_start`, `previous_week`, `methodology_version`, `runs[]`, `status` | 위 응답 + `GET /runs` |

- 검색: `GET /entities/search?q=&language=ko`
- 측정 주: `GET /runs?language=ko` (이번 주가 `completed`면 `2026-51주차 기준`, 진행 중이면 `집계 중`)
- 주차 표기: GenRank 주는 일요일 00:00(KST)에 시작합니다. 주의 토요일이 속한 ISO 주 번호로 `2026-51주차`처럼 적고, 정확한 날짜 범위 `12.13(일) ~ 12.19(토)`를 함께 적습니다.
- API 문서: https://www.genrank.com/api/v2/docs.md · 이용 조건(Terms §3): 출처 GenRank.com 표기, 변형·재가공 수치를 GenRank의 결과로 제시하지 않음, GenRank의 보증으로 오인하게 하지 않음.

## 3. 실행 방법 (내려받아 바로 실행)

필요한 것: **Node.js 18 이상** 하나. 설치할 npm 패키지는 0개입니다(외부 라이브러리 없음).

```bash
git clone https://github.com/100sinida-droid/genrank-ai-seat.git
cd genrank-ai-seat
node scripts/dev-server.js
# -> http://localhost:4321  (데모 데이터로 바로 열림)
```

실제 GenRank.com 데이터로 열려면 API 키를 환경변수로 줍니다.

```bash
GENRANK_API_KEY=grk_여기에_발급키 node scripts/dev-server.js
# -> http://localhost:4321  [LIVE (GENRANK_API_KEY set)]
```

- API 키는 https://www.genrank.com/api-key 에서 Google 로그인 후 무료 발급(공모전 개발 트랙 등록 계정: 분당 20 / 하루 1,000 / 한 달 10,000건).
- 키는 **서버(`api/*.js`)에서만** 읽고 브라우저로 보내지 않습니다. GenRank API는 CORS 헤더가 없어 브라우저에서 직접 부를 수 없고, 그래서 서버 프록시(`/api/*`)만 호출합니다.
- 키가 없으면 앱은 **데모 모드**로 동작합니다: `demo/demo-data.json`(GenRank 응답과 같은 모양의 예시 데이터)을 쓰고, 화면 상단에 "데모 데이터" 배지를 띄웁니다. 배포된 사이트는 `GENRANK_API_KEY`가 설정되면 자동으로 라이브 데이터를 씁니다.

트랙별 시험 계정은 없습니다(로그인 없는 공개 앱).

### Vercel 배포

```bash
npx vercel deploy --prod --yes --token "$VERCEL_TOKEN" --scope namho-shin
# 환경변수 (프로덕션)
npx vercel env add GENRANK_API_KEY production --token "$VERCEL_TOKEN"
```

`vercel.json`의 `functions.api/*.js.maxDuration: 20`으로 서버리스 함수 시간을 늘려 두었습니다.

## 4. 환경변수

| 이름 | 필요 | 기본값 | 설명 |
|---|---|---|---|
| `GENRANK_API_KEY` | 라이브에 필요 | (없음 → 데모 모드) | GenRank.com API 키 (`grk_…`). 서버에서만 사용 |
| `GENRANK_API_BASE` | 선택 | `https://www.genrank.com/api/v2` | API 주소 (테스트용 목 서버) |
| `GENRANK_TIMEOUT_MS` | 선택 | `8000` | GenRank 호출 한 번의 제한 시간 |
| `PORT` | 선택 | `4321` | 로컬 dev 서버 포트 |

## 5. 폴더 구조

```
index.html              한 페이지 앱 껍데기 (헤더·푸터)
assets/style.css        모바일 우선 스타일 (외부 폰트·CDN 없음)
assets/app.js           화면 로직 (바닐라 JS, 해시 라우팅: #/, #/search, #/brand/<이름>)
api/search.js           GET /api/search?q=      → /entities/search
api/brand.js            GET /api/brand?id=     → overview + rankings×3 + matrix×3 + regions
api/matrix.js           GET /api/matrix?key=&entity=  → 4번째 카테고리부터 필요할 때만
api/week.js             GET /api/week          → /runs (측정 주·집계 상태)
lib/genrank.js          GenRank API 클라이언트: Bearer 키, 시간 제한, TTL 캐시, ETag(304), 오류 변환
lib/derive.js           순위 변동·AI별 언급률·주차 계산 같은 순수 함수들
lib/source.js           라이브 ↔ 데모 전환
lib/demo.js             데모 픽스처를 GenRank 응답 모양으로 제공
lib/http.js             JSON 응답·캐시 헤더·오류 응답 도우미
demo/demo-data.json     데모 데이터 (실제 응답 아님)
scripts/dev-server.js   로컬 서버 (Vercel과 같은 (req,res) 시그니처로 api/*.js 실행)
scripts/build_demo.py   demo-data.json 생성 스크립트
tests/                  단위 테스트 + Playwright E2E + 라이브(목 업스트림) 테스트
```

## 6. 호출 한도와 캐시

- 한 브랜드 화면(콜드) = `overview` 1 + `regions` 1 + (상위 3개 카테고리 × (`rankings` + `matrix`)) ≤ 8회. `regions`는 24시간, 나머지는 6시간 캐시합니다.
- **3겹 캐시**: ①함수 메모리 TTL 캐시(같은 인스턴스 재사용) ②`ETag`/`If-None-Match`로 304 응답 ③응답의 `Cache-Control: s-maxage=21600, stale-while-revalidate=86400`로 Vercel 엣지 캐시. 한 번 받은 응답은 다음 방문자에게 API 호출 없이 나갑니다.
- 업스트림이 429·5xx이거나 시간 초과이면, 마지막 정상 응답이 있으면 그것을 `stale`로 계속 보여 주고(`X-Cache: STALE`) 없으면 화면에 이유와 재시도 버튼을 보여 줍니다.
- `GET /api/week`는 60초 TTL(GenRank `/runs`도 60초 캐시)입니다.

자세한 흐름은 [ARCHITECTURE.md](ARCHITECTURE.md) 참고.

## 7. 오류·빈 결과·느린 응답 처리

| 상황 | 화면 |
|---|---|
| 검색 결과 0개 | "‘○○’의 자리를 찾지 못했어요" + 다시 찾기 폼 + 예시 |
| 색인에 없음(404) | "자리를 찾지 못했어요" + 그 이름으로 검색·처음으로 버튼 |
| 느린 응답 | 스켈레톤 로딩("불러오는 중…") — 20초 넘으면 시간 초과 안내 |
| 429 한도 / 503 / 타임아웃 / 키 거부 | 이유·대기 시간·「다시 시도」 버튼이 있는 오류 패널 |
| 일부 카테고리 자료만 실패 | 그 카테고리의 「AI별 자리」만 안내 문구로 대체하고 나머지 화면은 그대로 |
| 아직 어느 카테고리에도 없음 | "아직 AI 추천에 자리가 없어요" 안내 |

## 8. 테스트

```bash
node --test tests/*.test.js          # 순수 함수 단위 테스트 7개
python3 scripts/build_demo.py        # 데모 데이터 재생성
python3 tests/e2e_ui.py              # Playwright: 첫 화면→검색→자리→탭 전환→복사,
                                     #   429 오류→재시도, 빈 결과, 느린 응답, 모바일 390px
python3 tests/live_mock_test.py      # GENRANK_API_KEY를 켠 라이브 경로를 로컬 목 업스트림으로 검증:
                                     #   Bearer 헤더, 6회 fan-out, 캐시 HIT, 429/401/503/타임아웃 변환
```
(Playwright 테스트는 `pip install playwright && playwright install chromium` 필요)

## 9. AI 도구 사용

- 코드 작성·검토 보조에 생성형 AI(Claude)를 사용했습니다. 문제 정의, 데이터 선택, API 설계, 문구, 테스트와 검증은 직접 수행했습니다.
- 앱은 런타임에 어떤 LLM도 호출하지 않습니다. 모든 숫자는 GenRank.com API v2가 계산한 그대로입니다.

## 10. 출처·라이선스

- 데이터: **Source: GenRank.com** — GenRank.com Data, Terms of Service §3 (https://www.genrank.com/terms#data-license). 본 앱은 GenRank.com과 제휴하거나 보증을 받지 않았습니다.
- 코드: MIT License (LICENSE 파일 참고).
