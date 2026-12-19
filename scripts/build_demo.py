#!/usr/bin/env python3
"""Build app/demo/demo-data.json — the offline DEMO fixture for AI의 자리.

The fixture is shaped exactly like GenRank API v2 responses so that the same
server code (lib/derive.js, api/*.js) runs for demo and live data. It is NOT
real GenRank.com data and every response built from it carries demo: true;
the app shows a clear "데모 데이터" badge. Live data replaces it as soon as
GENRANK_API_KEY is set.

Run:  python3 scripts/build_demo.py
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "demo" / "demo-data.json"

LANG = "ko"
METH = "7.1"
WEEKS = ["2026-11-22", "2026-11-29", "2026-12-06", "2026-12-13"]  # Sundays (KST)
LATEST, PREV = WEEKS[-1], WEEKS[-2]

SURFACES = [
    {"model_id": "demo/openai-gpt", "name": "ChatGPT", "role": "scored", "weight": 0.28},
    {"model_id": "demo/naver-ai-briefing", "name": "네이버 AI 브리핑", "role": "scored", "weight": 0.19},
    {"model_id": "demo/naver-ai-tab", "name": "네이버 AI탭", "role": "scored", "weight": 0.12},
    {"model_id": "demo/anthropic-claude", "name": "Claude", "role": "scored", "weight": 0.15},
    {"model_id": "demo/google-gemini", "name": "Gemini", "role": "scored", "weight": 0.14},
    {"model_id": "demo/google-ai-overview", "name": "구글 AI 개요", "role": "scored", "weight": 0.12},
]

REGIONS = {
    "regions": [
        {"id": "demo-reg-seoul", "slug": "seoul", "level": "sido", "parent_id": None, "name_ko": "서울특별시", "name_en": "Seoul", "aliases": [], "leaves": []},
        {"id": "demo-reg-gangnam", "slug": "seoul-gangnam-gu", "level": "sigungu", "parent_id": "demo-reg-seoul", "name_ko": "서울 강남구", "name_en": "Gangnam-gu, Seoul", "aliases": ["강남"], "leaves": [{"key": "services-restaurant-brands", "published": True, "weeks_measured": 8}]},
        {"id": "demo-reg-mapo", "slug": "seoul-mapo-gu", "level": "sigungu", "parent_id": "demo-reg-seoul", "name_ko": "서울 마포구", "name_en": "Mapo-gu, Seoul", "aliases": ["마포"], "leaves": [{"key": "services-restaurant-brands", "published": True, "weeks_measured": 8}]},
        {"id": "demo-reg-busan", "slug": "busan", "level": "sido", "parent_id": None, "name_ko": "부산광역시", "name_en": "Busan", "aliases": [], "leaves": []},
        {"id": "demo-reg-haeundae", "slug": "busan-haeundae-gu", "level": "sigungu", "parent_id": "demo-reg-busan", "name_ko": "부산 해운대구", "name_en": "Haeundae-gu, Busan", "aliases": ["해운대"], "leaves": [{"key": "services-restaurant-brands", "published": True, "weeks_measured": 6}]},
        {"id": "demo-reg-gyeonggi", "slug": "gyeonggi", "level": "sido", "parent_id": None, "name_ko": "경기도", "name_en": "Gyeonggi-do", "aliases": [], "leaves": []},
        {"id": "demo-reg-bundang", "slug": "seongnam-bundang-gu", "level": "sigungu", "parent_id": "demo-reg-gyeonggi", "name_ko": "성남시 분당구", "name_en": "Bundang-gu, Seongnam", "aliases": ["분당"], "leaves": [{"key": "services-food-cafe-bakery", "published": True, "weeks_measured": 5}]},
        {"id": "demo-reg-songpa", "slug": "seoul-songpa-gu", "level": "sigungu", "parent_id": "demo-reg-seoul", "name_ko": "서울 송파구", "name_en": "Songpa-gu, Seoul", "aliases": ["송파"], "leaves": [{"key": "services-food-cafe-bakery", "published": True, "weeks_measured": 6}]},
    ]
}

RUNS = {
    "runs": [
        {"id": "demo-run-1213-n", "week_start": LATEST, "scope": "national", "language": "ko", "trigger_type": "scheduled", "status": "completed", "questions_total": 6530, "questions_completed": 6530, "started_at": "2026-12-19T02:00:00+09:00", "completed_at": "2026-12-19T09:40:00+09:00", "routes": {"batch": 6200, "direct": 330, "openrouter": 0}},
        {"id": "demo-run-1206-n", "week_start": PREV, "scope": "national", "language": "ko", "trigger_type": "scheduled", "status": "completed", "questions_total": 6480, "questions_completed": 6480, "started_at": "2026-12-12T02:00:00+09:00", "completed_at": "2026-12-12T09:31:00+09:00", "routes": {"batch": 6150, "direct": 330, "openrouter": 0}},
        {"id": "demo-run-1129-n", "week_start": WEEKS[1], "scope": "national", "language": "ko", "trigger_type": "scheduled", "status": "completed", "questions_total": 6410, "questions_completed": 6410, "started_at": "2026-12-05T02:00:00+09:00", "completed_at": "2026-12-05T09:28:00+09:00", "routes": {"batch": 6080, "direct": 330, "openrouter": 0}},
    ]
}


def cat(key, ko, en, level=2, geo="country"):
    return {"key": key, "name_ko": ko, "name_en": en, "level": level, "geo_mode": geo}


def trend(c, points):
    return {"category": c, "points": [{"week_start": w, "methodology_version": METH, "rank": r, "total": t} for w, r, t in points]}


def matrix(c, rows, trials):
    """rows: [(name, [mentions per surface])], in SURFACES order."""
    out = []
    for i, (name, mentions) in enumerate(rows):
        cells = [{"model_id": s["model_id"], "trials": trials[j], "mentions": mentions[j]} for j, s in enumerate(SURFACES)]
        out.append({
            "id": f"demo-{c['key']}-{i}", "slug": name, "name": name, "rank": i + 1, "pinned": False,
            "cells": cells, "total": {"trials": sum(trials), "mentions": sum(mentions)},
        })
    return {
        "meta": {"generated_at": "2026-12-19T10:00:00+09:00", "demo": True},
        "category": {k: c[k] for k in ("key", "name_ko", "name_en", "level", "geo_mode")},
        "window": {"from_week": WEEKS[0], "to_week": LATEST},
        "surfaces": SURFACES, "rows": out,
    }


# ---------------------------------------------------------------- brands ----
# Each brand: identity + categories + ranking rows + matrix + trend + questions ...

BRANDS = {}

BRANDS["맘스터치"] = {
    "entity": {
        "id": "demo-ent-momstouch", "slug": "맘스터치", "name": "맘스터치", "type": "브랜드",
        "aliases": ["Mom's Touch", "맘스터치싸이버거"], "website": "https://www.momstouch.co.kr",
        "region_id": None, "parent_entity_id": None,
        "categories": [],  # filled below from cats
        "description": "국내 최대 규모의 토종 햄버거 프랜차이즈.",
        "region": None, "parent": None,
        "score_summary": {"inclusion_rate_4w": 0.712, "trials_4w": 720, "mentions_4w": 513, "questions": 38},
    },
    "cats": [
        {"c": cat("services-restaurant-brands", "외식 프랜차이즈", "Restaurant Franchises", 2), "rank": 1, "total": 34, "score": 1842.6, "mentions_4w": 312, "questions": 26,
         "prev": 2,
         "rankings": [("맘스터치", 1, 2), ("버거킹", 2, 1), ("동대문 엽기떡볶이", 3, 3), ("샐러디", 4, 5), ("bhc", 5, 4), ("롯데리아", 6, 7), ("KFC", 7, 8), ("서브웨이", 8, 6), ("맥도날드", 9, 9), ("파파이스", 10, 10)],
         "trend": [(WEEKS[0], 3, 34), (WEEKS[1], 2, 34), (WEEKS[2], 2, 34), (WEEKS[3], 1, 34)],
         "trials": [28, 26, 24, 25, 27, 22],
         "rows": [("맘스터치", [24, 17, 15, 19, 21, 16]), ("버거킹", [22, 16, 15, 17, 20, 15]), ("동대문 엽기떡볶이", [15, 12, 10, 10, 12, 9]), ("샐러디", [12, 9, 8, 8, 9, 6]), ("bhc", [10, 8, 6, 7, 7, 5])]},
        {"c": cat("products-food-burger", "수제버거·버거", "Burgers", 3), "rank": 2, "total": 19, "score": 901.4, "mentions_4w": 158, "questions": 14,
         "prev": 2,
         "rankings": [("버거킹", 1, 1), ("맘스터치", 2, 2), ("롯데리아", 3, 3), ("KFC", 4, 5), ("맥도날드", 5, 4), ("서브웨이", 6, 6), ("쉐이크쉑", 7, 7), ("파이브가이즈", 8, 8)],
         "trend": [(WEEKS[0], 3, 19), (WEEKS[1], 3, 19), (WEEKS[2], 2, 19), (WEEKS[3], 2, 19)],
         "trials": [22, 20, 18, 19, 21, 17],
         "rows": [("버거킹", [18, 14, 13, 14, 16, 12]), ("맘스터치", [17, 12, 10, 13, 14, 11]), ("롯데리아", [11, 9, 8, 8, 9, 7]), ("KFC", [8, 6, 5, 5, 6, 4]), ("맥도날드", [7, 6, 5, 5, 6, 5])]},
    ],
    "questions": [
        {"slug": "demo-q1", "text": "밖에서 먹을 만한 외식 프랜차이즈 추천해 줘", "inclusion_rate_4w": 0.93, "mean_rank": 1.4},
        {"slug": "demo-q2", "text": "가성비 좋은 버거 프랜차이즈 어디가 좋아?", "inclusion_rate_4w": 0.88, "mean_rank": 1.6},
        {"slug": "demo-q3", "text": "아이랑 같이 갈 만한 패스트푸드 매장 추천해 줘", "inclusion_rate_4w": 0.74, "mean_rank": 2.1},
        {"slug": "demo-q4", "text": "치킨 말고 다른 배달 패스트푸드 브랜드 뭐 있어?", "inclusion_rate_4w": 0.61, "mean_rank": 2.8},
        {"slug": "demo-q5", "text": "싸이버거 파는 곳 알려 줘", "inclusion_rate_4w": 0.55, "mean_rank": 1.2},
    ],
    "co_mentions": [("버거킹", 142), ("롯데리아", 118), ("bhc", 97), ("KFC", 88), ("서브웨이", 71), ("동대문 엽기떡볶이", 54)],
    "sources": [("m.place.naver.com", "directory", 41), ("blog.naver.com", "community", 33), ("www.momstouch.co.kr", "other", 28), ("www.youtube.com", "social", 22), ("www.siksinhot.com", "directory", 17), ("ko.wikipedia.org", "reference", 12)],
    "regions": [("demo-reg-gangnam", "services-restaurant-brands", 1), ("demo-reg-mapo", "services-restaurant-brands", 2), ("demo-reg-haeundae", "services-restaurant-brands", 2), ("demo-reg-bundang", "services-restaurant-brands", 4)],
}

BRANDS["컴포즈커피"] = {
    "entity": {
        "id": "demo-ent-compose", "slug": "컴포즈커피", "name": "컴포즈커피", "type": "브랜드",
        "aliases": ["COMPOSE COFFEE", "컴포즈"], "website": "https://composecoffee.com",
        "region_id": None, "parent_entity_id": None, "categories": [],
        "description": "저가 커피 시장을 키운 국내 커피 프랜차이즈.",
        "region": None, "parent": None,
        "score_summary": {"inclusion_rate_4w": 0.644, "trials_4w": 410, "mentions_4w": 264, "questions": 21},
    },
    "cats": [
        {"c": cat("services-food-cafe-bakery", "카페 및 베이커리", "Cafes & Bakeries", 2), "rank": 1, "total": 28, "score": 1290.2, "mentions_4w": 244, "questions": 19,
         "prev": 2,
         "rankings": [("컴포즈커피", 1, 2), ("투썸", 2, 1), ("빽다방", 3, 4), ("스타벅스", 4, 3), ("메가커피", 5, 5), ("이디야", 6, 6), ("커피빈", 7, 7), ("엔제리너스", 8, 8)],
         "trend": [(WEEKS[0], 3, 28), (WEEKS[1], 2, 28), (WEEKS[2], 2, 28), (WEEKS[3], 1, 28)],
         "trials": [24, 22, 20, 21, 23, 19],
         "rows": [("컴포즈커피", [19, 14, 12, 14, 16, 12]), ("투썸", [18, 15, 13, 15, 15, 12]), ("빽다방", [12, 10, 8, 9, 9, 7]), ("스타벅스", [16, 15, 14, 15, 16, 13]), ("메가커피", [11, 9, 8, 8, 8, 6])]},
    ],
    "questions": [
        {"slug": "demo-q-c1", "text": "가성비 좋은 커피 프랜차이즈 추천해 줘", "inclusion_rate_4w": 0.9, "mean_rank": 1.5},
        {"slug": "demo-q-c2", "text": "동네에서 자주 보는 저가 커피 브랜드 뭐가 있어?", "inclusion_rate_4w": 0.78, "mean_rank": 1.9},
        {"slug": "demo-q-c3", "text": "아메리카노 저렴한 카페 체인 알려 줘", "inclusion_rate_4w": 0.66, "mean_rank": 2.4},
    ],
    "co_mentions": [("메가커피", 88), ("빽다방", 71), ("스타벅스", 64), ("투썸", 52), ("이디야", 47)],
    "sources": [("blog.naver.com", "community", 27), ("m.place.naver.com", "directory", 25), ("www.youtube.com", "social", 14), ("composecoffee.com", "other", 12), ("www.instagram.com", "social", 9)],
    "regions": [("demo-reg-songpa", "services-food-cafe-bakery", 2), ("demo-reg-mapo", "services-food-cafe-bakery", 3), ("demo-reg-bundang", "services-food-cafe-bakery", 1)],
}

BRANDS["넷플릭스"] = {
    "entity": {
        "id": "demo-ent-netflix", "slug": "넷플릭스", "name": "넷플릭스", "type": "브랜드",
        "aliases": ["Netflix"], "website": "https://www.netflix.com/kr/",
        "region_id": None, "parent_entity_id": None, "categories": [],
        "description": "구독형 동영상 스트리밍 서비스.",
        "region": None, "parent": None,
        "score_summary": {"inclusion_rate_4w": 0.882, "trials_4w": 380, "mentions_4w": 335, "questions": 16},
    },
    "cats": [
        {"c": cat("software-entertainment-videostreaming", "영상 스트리밍 앱", "Video Streaming Apps", 3, "country"), "rank": 1, "total": 16, "score": 2301.8, "mentions_4w": 310, "questions": 15,
         "prev": 1,
         "rankings": [("넷플릭스", 1, 1), ("TVING", 2, 3), ("쿠팡플레이", 3, 2), ("디즈니+", 4, 4), ("Wavve", 5, 5), ("애플 TV+", 6, 6), ("왓챠", 7, 7), ("라프텔", 8, 8)],
         "trend": [(WEEKS[0], 1, 16), (WEEKS[1], 1, 16), (WEEKS[2], 1, 16), (WEEKS[3], 1, 16)],
         "trials": [26, 24, 22, 23, 25, 21],
         "rows": [("넷플릭스", [25, 21, 19, 21, 23, 19]), ("TVING", [16, 14, 13, 13, 15, 12]), ("쿠팡플레이", [15, 13, 12, 12, 13, 11]), ("디즈니+", [9, 8, 6, 7, 8, 6]), ("Wavve", [7, 6, 5, 5, 6, 5])]},
    ],
    "questions": [
        {"slug": "demo-q-n1", "text": "요즘 볼만한 영상 스트리밍 앱 추천해 줘", "inclusion_rate_4w": 0.95, "mean_rank": 1.2},
        {"slug": "demo-q-n2", "text": "한국 드라마 많은 OTT 어디야?", "inclusion_rate_4w": 0.84, "mean_rank": 1.8},
        {"slug": "demo-q-n3", "text": "가족이랑 같이 보기 좋은 스트리밍 서비스 알려 줘", "inclusion_rate_4w": 0.7, "mean_rank": 2.0},
    ],
    "co_mentions": [("TVING", 121), ("쿠팡플레이", 104), ("디즈니+", 87), ("Wavve", 68), ("애플 TV+", 41)],
    "sources": [("www.youtube.com", "social", 39), ("ko.wikipedia.org", "reference", 25), ("blog.naver.com", "community", 21), ("www.netflix.com", "other", 17), ("m.place.naver.com", "directory", 8)],
    "regions": [],
}


def build_brand(slug, spec, regions_index):
    ent = dict(spec["entity"])
    ent["categories"] = [dict(c["c"]) for c in spec["cats"]]

    overview = {
        "meta": {"generated_at": "2026-12-19T10:00:00+09:00", "week_start": LATEST, "demo": True},
        "entity": ent,
        "categories": [],
        "questions": [],
        "co_mentions": [],
        "sources": [],
        "regions": [],
        "trend": [],
        "runs": RUNS["runs"],
        "partial": [],
    }
    rankings_by_key = {}
    matrices = {}

    for item in spec["cats"]:
        c = item["c"]
        overview["categories"].append({**c, "rank": item["rank"], "total": item["total"], "score": item["score"], "mentions_4w": item["mentions_4w"], "questions": item["questions"]})
        overview["trend"].append(trend(c, item["trend"]))
        rows = []
        for name, rank, prev in item["rankings"]:
            rows.append({"id": ent["id"] if name == slug else f"demo-ent-{c['key']}-{rank}", "slug": name, "name": name, "rank": rank, "score": round(item["score"] * (1 - (rank - 1) * 0.08), 1), "previous_rank": prev})
        rankings_by_key[c["key"]] = {
            "meta": {"generated_at": "2026-12-19T10:00:00+09:00", "demo": True},
            "category": {k: c[k] for k in ("key", "name_ko", "name_en", "level", "geo_mode")},
            "week_start": LATEST, "previous_week": PREV, "methodology_version": METH,
            "total": item["total"], "offset": 0, "rankings": rows,
        }
        m = matrix(c, item["rows"], item["trials"])
        m["rows"][0]["id"] = ent["id"]
        m["rows"][0]["slug"] = slug
        m["rows"][0]["pinned"] = True
        matrices[f"{c['key']}::{slug}"] = m

    for i, q in enumerate(spec["questions"]):
        overview["questions"].append({"slug": q["slug"], "text": q["text"], "status": "active", "from_week": WEEKS[0], "to_week": None,
                                       "inclusion_rate_4w": q["inclusion_rate_4w"], "mean_rank": q["mean_rank"], "models": []})
    for i, (name, answers) in enumerate(spec["co_mentions"]):
        overview["co_mentions"].append({"id": f"demo-co-{i}", "slug": name, "name": name, "answers": answers, "questions": max(1, answers // 4), "surfaces": min(6, 2 + answers // 25)})
    for i, (domain, typ, answers) in enumerate(spec["sources"]):
        overview["sources"].append({"domain": domain, "type": typ, "answers": answers, "questions": max(1, answers // 4), "surfaces": min(6, 1 + answers // 12)})
    for i, (rid, ckey, rank) in enumerate(spec["regions"]):
        r = regions_index[rid]
        overview["regions"].append({"region_id": rid, "region_slug": r["slug"], "category_key": ckey, "question_id": f"demo-rq-{i}", "rank": rank,
                                     "score": round(400 / rank, 1), "week_start": LATEST})
    return overview, rankings_by_key, matrices


def main():
    regions_index = {r["id"]: r for r in REGIONS["regions"]}
    overviews, rankings, matrices = {}, {}, {}
    search_index = []
    for slug, spec in BRANDS.items():
        ov, rk, mx = build_brand(slug, spec, regions_index)
        overviews[slug] = ov
        rankings.update(rk)
        matrices.update(mx)
        ent = ov["entity"]
        search_index.append({
            "id": ent["id"], "slug": ent["slug"], "name": ent["name"], "type": ent["type"], "aliases": ent["aliases"],
            "website": ent["website"], "region_id": None, "parent_entity_id": None,
            "categories": [{k: c[k] for k in ("key", "name_ko", "name_en", "level", "geo_mode")} for c in ent["categories"]],
            "score_summary": ent["score_summary"], "match": {"kind": "name", "score": 1.0},
        })

    data = {
        "_note": "DEMO FIXTURE ONLY — not real GenRank.com data. Shaped like GenRank API v2 responses so the same server code runs in demo mode. Live mode uses GENRANK_API_KEY and never reads this file.",
        "demo": True,
        "generated_at": "2026-12-19T22:00:00+09:00",
        "search_index": search_index,
        "overviews": overviews,
        "rankings": rankings,
        "matrices": matrices,
        "regions": REGIONS,
        "runs": RUNS,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print("wrote", OUT, OUT.stat().st_size, "bytes; brands:", list(overviews))


if __name__ == "__main__":
    main()
