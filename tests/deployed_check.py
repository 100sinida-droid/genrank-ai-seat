#!/usr/bin/env python3
"""Check the deployed site (production URL) end to end and save evidence screenshots.

Usage:  python3 tests/deployed_check.py [url]
"""
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT.parent / "evidence"
EVIDENCE.mkdir(parents=True, exist_ok=True)
URL = (sys.argv[1] if len(sys.argv) > 1 else "https://genrank-ai-seat.vercel.app").rstrip("/")
checks = []


def check(name, cond, detail=""):
    checks.append((name, bool(cond), detail))
    print(("PASS " if cond else "FAIL ") + name + (f" — {detail}" if detail else ""))


def get_json(path):
    with urllib.request.urlopen(URL + path, timeout=30) as r:
        return r.status, json.loads(r.read().decode("utf-8"))


def main():
    status, week = get_json("/api/week")
    check("api/week 200", status == 200 and week.get("ok"), str(status))
    status, search = get_json("/api/search?q=" + urllib.parse.quote("맘스터치"))
    check("api/search", status == 200 and search.get("total", 0) >= 1, f"{status} total={search.get('total')}")
    status, brand = get_json("/api/brand?id=" + urllib.parse.quote("맘스터치"))
    check("api/brand", status == 200 and brand.get("ok") and brand.get("demo") is True, f"demo={brand.get('demo')}")

    with sync_playwright() as pw:
        b = pw.chromium.launch(args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 1280, "height": 900}, locale="ko-KR")
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(URL + "/", wait_until="domcontentloaded")
        page.wait_for_selector("#searchForm")
        page.wait_for_selector("#weekChip:not([hidden])", timeout=12000)
        check("deployed home title", "몇 번째일까" in page.inner_text("h1"))
        page.screenshot(path=str(EVIDENCE / "10_deployed_home.png"), full_page=True)

        page.fill("#q", "맘스터치")
        page.press("#q", "Enter")
        page.wait_for_selector(".results .result", timeout=12000)
        page.screenshot(path=str(EVIDENCE / "11_deployed_search.png"), full_page=True)
        page.click(".results .result")
        page.wait_for_selector(".seat-hero", timeout=15000)
        body = page.inner_text("main")
        check("deployed brand page", "외식 프랜차이즈" in body and "AI별 자리" in body and "출처: GenRank.com" in body)
        page.screenshot(path=str(EVIDENCE / "12_deployed_brand.png"), full_page=True)
        check("deployed no page errors", not errors, "; ".join(errors[:3]))
        ctx.close()

        ctx2 = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR")
        m = ctx2.new_page()
        m.goto(URL + "/#/brand/" + urllib.parse.quote("컴포즈커피"), wait_until="domcontentloaded")
        m.wait_for_selector(".seat-hero", timeout=15000)
        m.wait_for_timeout(300)
        m.screenshot(path=str(EVIDENCE / "13_deployed_brand_mobile.png"), full_page=True)
        overflow = m.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        check("deployed mobile no overflow", overflow <= 1, f"{overflow}px")
        ctx2.close()
        b.close()

    failed = [c for c in checks if not c[1]]
    print(f"\n{len(checks) - len(failed)}/{len(checks)} checks passed")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
