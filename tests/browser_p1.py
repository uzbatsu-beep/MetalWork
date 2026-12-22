"""Real Chromium regression (requires Python Playwright and installed Chromium).
Run: CHROMIUM_PATH=/path/to/chromium python tests/browser_p1.py
"""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium"), args=["--no-sandbox"])
    for width in (320, 360, 390, 768, 1280):
        page = browser.new_page(viewport={"width": width, "height": 900})
        page.route("https://**/*", lambda r: r.abort())
        page.goto((Path(__file__).resolve().parents[1] / "MechRad.html").as_uri())
        page.locator('[data-part-btn="4"]').focus()
        page.keyboard.press("Enter")
        page.locator("#ckCnt").wait_for()
        def all_checked():
            for checkbox in page.locator('input[data-ck]').all():
                checkbox.focus()
                if not checkbox.is_checked():
                    page.keyboard.press("Space")
            assert "15 из 15" in page.locator("#ckCnt").inner_text()
            assert page.locator("#ckDone .co-good").count() == 1
        all_checked()
        reset = page.locator("#ckReset")
        reset.scroll_into_view_if_needed()
        box = reset.bounding_box()
        assert box and box["x"] >= 0 and box["x"] + box["width"] <= width
        reset.click(timeout=3000)
        assert "0 из 15" in page.locator("#ckCnt").inner_text()
        all_checked()
        page.locator("#ckLine").select_option("Gi-Zeta")
        assert "0 из 15" in page.locator("#ckCnt").inner_text()
        assert page.locator("#ckDone .co-good").count() == 0
        all_checked()
        page.locator("#ckSize").fill("500/10")
        assert "0 из 15" in page.locator("#ckCnt").inner_text()
        assert page.locator("#ckDone .co-good").count() == 0
        all_checked()
        page.reload()
        page.locator('[data-part-btn="4"]').focus()
        page.keyboard.press("Enter")
        assert "15 из 15" in page.locator("#ckCnt").inner_text()
        page.locator("#ckLine").select_option("Savelli")
        page.reload()
        page.locator('[data-part-btn="4"]').focus()
        page.keyboard.press("Enter")
        assert "0 из 15" in page.locator("#ckCnt").inner_text()
        page.locator("#csN").fill("11.6")
        assert page.locator("#csN").evaluate("(e)=>e.validity.stepMismatch")
        assert page.locator("#csNp").inner_text() == "—"
        assert page.locator("#csB .b-good").count() == 0
        page.locator("#csN").fill("11")
        assert "20" in page.locator("#csNp").inner_text()
        page.locator("#csN").fill("12")
        assert "22" in page.locator("#csNp").inner_text()
        assert page.locator("#csB .b-good").count() == 1
        page.locator('[data-part-btn="3"]').focus()
        page.keyboard.press("Enter")
        assert page.locator("#lkTemp").inner_text() == "—"
        page.locator("#lkMed").select_option("air")
        assert "-0,34" in page.locator("#lkTemp").inner_text()
        page.locator("#lkDrop").fill("0.8")
        assert "реальная течь" in page.locator("#lkB").inner_text()
        page.locator("#lkMed").select_option("water")
        assert page.locator("#lkTemp").inner_text() == "—"
        assert "не оценивается" in page.locator("#lkB").inner_text()
        print(f"PASS 4 P1 + controls at {width}px")
        page.close()
    browser.close()
