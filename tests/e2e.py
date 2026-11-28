import os
import subprocess
import sys
import time
import urllib.request
from playwright.sync_api import sync_playwright

PORT = 4323
BASE = f"http://127.0.0.1:{PORT}/Six-Yao/"
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
NPM_BIN = "npm.cmd" if os.name == "nt" else "npm"


def launch_browser(p):
    try:
        return p.chromium.launch()
    except Exception:
        return p.chromium.launch(channel="msedge")


def wait_server(url: str) -> None:
    for _ in range(50):
        try:
            with urllib.request.urlopen(url, timeout=1) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError(f"Preview server failed to start at {url}")


def assert_no_overflow(page, label: str) -> None:
    dims = page.evaluate(
        "() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })"
    )
    assert dims["sw"] <= dims["cw"], f"{label}: horizontal overflow {dims['sw']} > {dims['cw']}"


def main() -> int:
    proc = subprocess.Popen(
        [NPM_BIN, "run", "preview", "--", "--port", str(PORT), "--host", "127.0.0.1"],
        cwd=ROOT,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    errors: list[str] = []

    try:
        wait_server(BASE)

        with sync_playwright() as p:
            browser = launch_browser(p)

            # 1. 桌面端自动起卦全流程 + 问事用神切换
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

            page.goto(BASE + "?theme=clear", wait_until="networkidle")
            page.wait_for_selector("body.scene-live", timeout=10000)
            assert_no_overflow(page, "desktop-idle")

            # 旧地址 iching.html 重定向到新版主页
            page.goto(BASE + "iching.html?theme=clear", wait_until="networkidle")
            page.wait_for_selector("body.scene-live", timeout=10000)
            assert page.url.startswith(BASE) and "iching.html" not in page.url, f"旧地址未跳转: {page.url}"

            for i in range(6):
                page.wait_for_selector("#ritualBtn:not([disabled])", timeout=5000)
                page.click("#ritualBtn")
                if i < 5:
                    page.wait_for_function(
                        f"() => (document.getElementById('ritualProgress')?.textContent || '').split('●').length - 1 === {i + 1}",
                        timeout=5000,
                    )
                else:
                    page.wait_for_selector("#result.open", timeout=5000)

            assert page.locator("#boardRows g").count() == 6
            assert page.locator("#resultInstall tbody tr").count() == 6
            assert "月建" in page.locator("#resultCalendar").inner_text()
            assert page.locator("#resultDimensions .dim-item").count() == 5
            dim_text = page.locator("#resultDimensions").inner_text()
            for kw in ["事业", "求职", "感情", "财运", "建议"]:
                assert kw in dim_text, f"多维解卦缺少 {kw}"

            # 切换问事类别（求财 / 婚姻男女）并校验多维高亮联动
            page.select_option("#topicSelect", "求财")
            assert "占求财" in page.locator("#resultAnalysisSummary").inner_text()
            assert "财运" in page.locator("#resultDimensions .dim-item.is-focus").inner_text()

            page.select_option("#topicSelect", "婚姻")
            page.wait_for_selector("#genderToggle:not([hidden])")
            male_text = page.locator("#resultAnalysisSummary").inner_text()
            page.click("#genderToggle")
            female_text = page.locator("#resultAnalysisSummary").inner_text()
            assert "妻财" in male_text and "官鬼" in female_text, "婚姻男女占切换用神失败"
            assert "感情" in page.locator("#resultDimensions .dim-item.is-focus").inner_text()

            # 2. 历史记录重装防漂移（构造跨日时间戳 2024-01-01 甲子日）
            page.evaluate(
                """() => {
                  const rec = [{ t: Date.UTC(2024, 0, 1, 4, 0, 0), values: [7,7,7,7,7,7], topic: '求财', male: true }];
                  localStorage.setItem('sy-history-v1', JSON.stringify(rec));
                }"""
            )
            page.reload(wait_until="networkidle")
            page.wait_for_selector("body.scene-live", timeout=10000)
            page.click("#historyBtn")
            page.wait_for_selector("#historyPanel.open")
            page.locator("#historyList .history-item").first.click()
            page.wait_for_selector("#result.open")
            cal_text = page.locator("#resultCalendar").inner_text()
            assert "2024-01-01" in cal_text and "日辰甲子" in cal_text and "旬空戌亥" in cal_text, f"历史日干支漂移: {cal_text}"

            # 3. 手动录入 + 撤销 + 已知序列推演（6,7,8,9,7,8 -> 泽水困）
            page.click("#againBtn")
            page.click("#modeManualBtn")
            page.click('[data-yao="6"]')
            page.click('[data-yao="7"]')
            page.click("#manualUndoBtn")
            assert "第 二 爻" in page.locator("#manualPrompt").inner_text()
            for v in [7, 8, 9, 7, 8]:
                page.click(f'[data-yao="{v}"]')
            page.wait_for_selector("#result.open")
            assert page.locator("#resultName").inner_text() == "泽水困"
            assert "本卦 泽水困 · 互卦 风火家人 · 变卦 水泽节" in page.locator("#resultHexes").inner_text()
            static_bar_fill = page.evaluate("() => getComputedStyle(document.querySelector('#boardRows rect.bar:not(.moving)')).fill")
            assert static_bar_fill == "rgb(0, 0, 0)", f"静爻颜色非纯黑: {static_bar_fill}"

            # 4. 四时主题切换与会话保持
            labels = []
            for _ in range(4):
                page.click("#themeBtn")
                labels.append(page.locator("#themeBtn").inner_text())
            assert len(set(labels)) == 4, f"主题未覆盖四套: {labels}"

            # 5. 卦库检索抽屉
            page.click("#browseBtn")
            page.wait_for_selector("#browsePanel.open")
            page.fill("#searchHex", "既济")
            assert page.locator("#browseGrid .browse-item").count() == 1
            page.locator("#browseGrid .browse-item").first.click()
            page.wait_for_selector("#result.open")
            assert page.locator("#resultName").inner_text() == "水火既济"
            assert page.locator("#resultAnalysisBox").is_hidden()
            ctx.close()

            # 6. 新建无痕上下文验证分享链接还原
            sctx = browser.new_context(viewport={"width": 1440, "height": 900})
            spage = sctx.new_page()
            spage.on("console", lambda m: errors.append(f"s.console.{m.type}: {m.text}") if m.type == "error" else None)
            spage.on("pageerror", lambda e: errors.append(f"s.pageerror: {e}"))
            spage.goto(BASE + "?hex=678978&date=2026-11-09&topic=求财", wait_until="networkidle")
            spage.wait_for_selector("#result.open", timeout=10000)
            assert spage.locator("#resultName").inner_text() == "泽水困"
            assert "2026-11-09 · 月建亥 · 日辰丁亥 · 旬空午未" in spage.locator("#resultCalendar").inner_text()
            assert "占求财" in spage.locator("#resultAnalysisSummary").inner_text()
            sctx.close()

            # 7. 移动端（390x844）零溢出与手动录入交互
            mctx = browser.new_context(viewport={"width": 390, "height": 844})
            mpage = mctx.new_page()
            mpage.on("console", lambda m: errors.append(f"m.console.{m.type}: {m.text}") if m.type == "error" else None)
            mpage.on("pageerror", lambda e: errors.append(f"m.pageerror: {e}"))
            mpage.goto(BASE + "?theme=dusk", wait_until="networkidle")
            mpage.wait_for_selector("body.scene-live", timeout=10000)
            assert_no_overflow(mpage, "mobile-idle")
            mpage.click("#modeManualBtn")
            for v in [6, 7, 8, 9, 7, 8]:
                mpage.click(f'[data-yao="{v}"]')
            mpage.wait_for_selector("#result.open", timeout=5000)
            assert_no_overflow(mpage, "mobile-result")
            mctx.close()

            browser.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()

    assert not errors, f"Browser runtime errors: {errors}"
    print("ok: Playwright E2E passed (desktop + mobile + share + history + manual + themes + library)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
