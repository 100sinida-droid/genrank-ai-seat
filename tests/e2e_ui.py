#!/usr/bin/env python3
"""Playwright end-to-end check of AI의 자리 against the local dev server (demo mode).

Usage:  python3 tests/e2e_ui.py
Saves screenshots to ../evidence/ .
"""
import json
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT.parent / "evidence"
EVIDENCE.mkdir(parents=True, exist_ok=True)
NODE = os.environ.get("NODE_BIN", "/workspace/tools/node/bin/node")
PORT = int(os.environ.get("TEST_PORT", "4391"))
BASE = f"http://127.0.0.1:{PORT}"

checks = []


def check(name, condition, detail=""):
    checks.append((name, bool(condition), detail))
    print(("PASS " if condition else "FAIL ") + name + (f" — {detail}" if detail else ""))


def wait_port(port, timeout=15.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        with socket.socket() as s:
            s.settimeout(0.4)
            if s.connect_ex(("127.0.0.1", port)) == 0:
                return True
        time.sleep(0.15)
    return False


def main():
    env = dict(os.environ)
    env.pop("GENRANK_API_KEY", None)  # demo mode
    env["PORT"] = str(PORT)
    server = subprocess.Popen([NODE, "scripts/dev-server.js"], cwd=str(ROOT), env=env,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    try:
        if not wait_port(PORT):
            print(server.stdout.read().decode("utf-8", "replace"))
            raise SystemExit("dev server did not start")
        run_checks()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()
    failed = [c for c in checks if not c[1]]
    print(f"\n{len(checks) - len(failed)}/{len(checks)} checks passed")
    if failed:
        for name, _, detail in failed:
            print(" FAILED:", name, detail)
        sys.exit(1)


def run_checks():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--no-sandbox"])
        # ---------------- desktop
        ctx = browser.new_context(viewport={"width": 1280, "height": 900}, locale="ko-KR")
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append("console:" + m.text) if m.type == "error" else None)

        page.goto(BASE + "/", wait_until="domcontentloaded")
        page.wait_for_selector("#searchForm")
        page.wait_for_selector("#weekChip:not([hidden])", timeout=8000)
        check("home: hero heading", "몇 번째일까" in page.inner_text("h1"))
        check("home: week chip", "2026-51주차" in page.inner_text("#weekChip"), page.inner_text("#weekChip"))
        check("home: attribution in footer", "출처: GenRank.com" in page.inner_text("footer"))
        page.screenshot(path=str(EVIDENCE / "01_home_desktop.png"), full_page=True)

        # search from the home form
        page.fill("#q", "맘스터치")
        page.press("#q", "Enter")
        page.wait_for_selector(".results .result", timeout=8000)
        check("search: result shown", "맘스터치" in page.inner_text(".results"))
        page.screenshot(path=str(EVIDENCE / "02_search_desktop.png"), full_page=True)

        page.click(".results .result")
        page.wait_for_selector(".seat-hero", timeout=8000)
        body = page.inner_text("main")
        check("brand: seat number", "1" in page.inner_text(".seat-badge") and "번 자리" in page.inner_text(".seat-badge"))
        check("brand: category name", "외식 프랜차이즈" in body)
        check("brand: seat change", "1계단 상승" in body, "delta line")
        check("brand: AI seats section", "AI별 자리" in body and "ChatGPT" in body)
        check("brand: best AI verdict", "ChatGPT" in page.inner_text(".ai-verdict"))
        check("brand: seat list with me highlighted", page.locator(".seat-row.me").count() == 1)
        check("brand: questions", page.locator(".q-item").count() > 0)
        check("brand: regions", "동네에서의 자리" in body and "서울 강남구" in body)
        check("brand: co-mentions", "함께 불리는 브랜드" in body)
        check("brand: sources", "AI가 인용한 출처" in body)
        check("brand: attribution", "출처: GenRank.com" in page.inner_text(".attrib") and "2026-51주차" in page.inner_text(".attrib"))
        check("brand: demo banner visible", "데모 데이터" in page.inner_text(".demo-banner"))
        page.screenshot(path=str(EVIDENCE / "03_brand_desktop.png"), full_page=True)

        # switch category tab
        tabs = page.locator(".tab")
        if tabs.count() > 1:
            tabs.nth(1).click()
            page.wait_for_function("document.querySelector('.seat-main h2') && document.querySelector('.seat-main h2').textContent.includes('버거')", timeout=5000)
            check("brand: tab switch", "2" in page.inner_text(".seat-badge") and "수제버거" in page.inner_text(".seat-main"))
        else:
            check("brand: tab switch", False, "only one category tab rendered")

        # copy summary button
        page.click("#shareBtn")
        page.wait_for_selector(".toast.show", timeout=3000)
        check("brand: share toast", "복사했어요" in page.inner_text("#toast"), page.inner_text("#toast"))
        clip = page.evaluate("navigator.clipboard.readText()")
        check("brand: share text content", "[AI의 자리] 맘스터치" in clip and "출처: GenRank.com" in clip, clip[:120])

        # ---------------- error state (429 from our API)
        def fail_429(route):
            route.fulfill(status=429, content_type="application/json",
                          body=json.dumps({"ok": False, "code": "QUOTA_EXCEEDED", "error": "오늘의 GenRank API 호출 한도를 다 썼어요.", "retryAfter": 120}))

        page.route("**/api/brand*", fail_429)
        page.goto(BASE + "/#/brand/%EB%84%B7%ED%94%8C%EB%A6%AD%EC%8A%A4", wait_until="domcontentloaded")
        page.wait_for_selector(".error-panel", timeout=8000)
        check("error: panel shown", "지금은 요청이 잠시 몰렸어요" in page.inner_text(".error-panel"))
        check("error: retry hint", "120초" in page.inner_text(".error-panel"))
        page.screenshot(path=str(EVIDENCE / "04_error_state.png"), full_page=True)
        page.unroute("**/api/brand*")
        page.click("#retryBtn")
        page.wait_for_selector(".seat-hero", timeout=8000)
        check("error: retry recovers", "넷플릭스" in page.inner_text(".brand-head"))

        # ---------------- empty search result
        page.goto(BASE + "/#/search?q=zzzzzz", wait_until="domcontentloaded")
        page.wait_for_selector(".empty", timeout=8000)
        check("empty: message", "찾지 못했어요" in page.inner_text(".empty"))
        page.screenshot(path=str(EVIDENCE / "05_empty_search.png"), full_page=True)

        # ---------------- slow response: skeleton shown first
        def slow(route):
            time.sleep(1.2)
            route.continue_()

        page.route("**/api/search*", slow)
        page.goto(BASE + "/#/search?q=%EB%84%B7%ED%94%8C%EB%A6%AD%EC%8A%A4", wait_until="domcontentloaded")
        page.wait_for_selector(".skeleton", timeout=3000)
        check("slow: skeleton shown", page.locator(".skeleton").count() > 0)
        page.wait_for_selector(".results .result", timeout=8000)
        check("slow: results appear after wait", "넷플릭스" in page.inner_text(".results"))
        page.unroute("**/api/search*")

        check("desktop: no page errors", not [e for e in errors if "429" not in e], "; ".join(errors[:3]))
        ctx.close()

        # ---------------- mobile (390 x 844, typical phone)
        ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                   is_mobile=True, has_touch=True, locale="ko-KR")
        m = ctx2.new_page()
        merrors = []
        m.on("pageerror", lambda e: merrors.append(str(e)))
        m.goto(BASE + "/", wait_until="domcontentloaded")
        m.wait_for_selector("#searchForm")
        m.screenshot(path=str(EVIDENCE / "06_home_mobile.png"), full_page=True)
        m.goto(BASE + "/#/brand/%EB%A7%98%EC%8A%A4%ED%84%B0%EC%B9%98", wait_until="domcontentloaded")
        m.wait_for_selector(".seat-hero", timeout=8000)
        m.wait_for_timeout(300)
        m.screenshot(path=str(EVIDENCE / "07_brand_mobile.png"), full_page=True)
        overflow = m.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        check("mobile: no horizontal overflow", overflow <= 1, f"overflow {overflow}px")
        # touch targets: smallest button height
        small = m.evaluate("""() => {
            const els = [...document.querySelectorAll('button, a.tab, a.result')];
            return els.map(e => e.getBoundingClientRect().height).filter(h => h > 0).sort((a,b)=>a-b)[0] || 0;
        }""")
        check("mobile: tap targets >= 32px", small >= 32, f"min {small:.1f}px")
        font = m.evaluate("getComputedStyle(document.querySelector('.q-text, .seat-total')).fontSize")
        check("mobile: readable body text (>=13px)", float(font.replace('px', '')) >= 13, font)
        check("mobile: no page errors", not merrors, "; ".join(merrors[:3]))
        ctx2.close()
        browser.close()


if __name__ == "__main__":
    main()
