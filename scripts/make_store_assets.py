#!/usr/bin/env python3
"""Builds the store screenshots in store/ from the real side panel UI.

Usage: python3 scripts/make_store_assets.py
Needs Playwright with Chromium (same as test/run_tests.py).
"""
import asyncio
import base64
import glob
import os
import shutil
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

EXT = str(Path(__file__).resolve().parent.parent)
STORE = Path(EXT) / "store"
STORE.mkdir(exist_ok=True)


async def capture_panels():
    exe = sorted(glob.glob(os.path.expanduser("~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome")))[-1]
    async with async_playwright() as p:
        profile = tempfile.mkdtemp(prefix="deepview-store-")
        ctx = await p.chromium.launch_persistent_context(
            profile,
            headless=False,
            executable_path=exe,
            args=["--headless=new", f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--no-sandbox"],
        )
        worker = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
        extension_id = worker.url.split("/")[2]
        await worker.evaluate(
            "(s) => chrome.storage.local.clear().then(() => chrome.storage.local.set(s))",
            {
                "apiKey": "demo-key", "model": "gemini-live-1", "vision": True, "history": True,
                "onboardingSeen": True, "theme": "light", "mode": "ask", "mcpBridge": True,
                "mcpToken": "demo-pairing-token-7f3a", "mcpPort": 17373,
                "allowedSites": ["academy.example.com"], "speaker": True,
            },
        )
        page = await ctx.new_page()
        await page.set_viewport_size({"width": 400, "height": 800})
        await page.goto(f"chrome-extension://{extension_id}/sidepanel.html?debug=1")
        await page.wait_for_function("() => !!globalThis.deepview")

        # 1. Chat with a document
        await page.evaluate(
            """() => {
            document.getElementById('tabTitle').textContent = 'Module 4 — Support Assistant Review';
            document.getElementById('tabHost').textContent = 'academy.example.com';
            const log = document.getElementById('log');
            const empty = document.getElementById('emptyState'); if (empty) empty.remove();
            const msg = (cls, text) => {
              const n = document.createElement('div'); n.className = cls;
              const t = document.createElement('div'); t.className = cls.includes('ai') ? 'text md' : 'text'; t.textContent = text;
              n.append(t); return n;
            };
            log.append(msg('msg user', 'Assess this page: what works well and what could be improved?'));
            const tool = document.createElement('div'); tool.className = 'tool'; tool.dataset.state = 'done';
            tool.innerHTML = '<span class="mark-cell">✓</span><span class="label">Reading the page</span>'; log.append(tool);
        }"""
        )
        await page.evaluate(
            """deepview.runner.run('show_in_panel', { title: 'Page assessment', markdown: '## What works well\\n\\n- **Clear structure** — the module brief lists deliverables and deadlines up front.\\n- **Good examples** — the rubric gives concrete criteria for each conversation.\\n\\n## What to improve\\n\\n1. **Move the deadlines** above the long overview so they are seen first.\\n2. **Add a checklist** for the final submission (transcripts, rubric, citations).\\n\\n| Area | Score |\\n| --- | --- |\\n| Clarity | 8 / 10 |\\n| Structure | 7 / 10 |' })"""
        )
        await page.evaluate(
            """() => {
            const log = document.getElementById('log');
            const n = document.createElement('div'); n.className = 'msg ai';
            const t = document.createElement('div'); t.className = 'text md';
            t.innerHTML = "<p>I've put a short assessment in the panel: the page is clear and well structured, with two quick improvements for the deadline and a submission checklist.</p>";
            n.append(t); log.append(n);
            document.getElementById('statusText').textContent = 'Listening';
            document.getElementById('mark').dataset.state = 'listening';
            document.getElementById('micBtn').setAttribute('aria-pressed', 'true');
            log.scrollTop = 0;
        }"""
        )
        await page.screenshot(path=str(STORE / "panel-chat.png"))

        # 2. Chat history
        await page.evaluate(
            """async () => {
            const now = Date.now();
            await new Promise((res, rej) => {
              const r = indexedDB.open('deepview', 1);
              r.onupgradeneeded = () => r.result.createObjectStore('chats', { keyPath: 'id' });
              r.onsuccess = () => {
                const tx = r.result.transaction('chats', 'readwrite'); const st = tx.objectStore('chats');
                const rows = [
                  ['What is this page about?', 4, 2 * 60e3],
                  ['Assess this page and tell me what could be improved', 12, 3 * 3600e3],
                  ['Search this site for wireless headphones', 8, 3 * 86400e3],
                  ['Summarise the terms and conditions page', 6, 6 * 86400e3],
                  ['Compare these two pricing plans', 10, 9 * 86400e3],
                  ['Find the refund policy', 5, 14 * 86400e3],
                ];
                for (const [title, n, ago] of rows) st.put({ id: crypto.randomUUID(), title, createdAt: now - ago, updatedAt: now - ago, model: 'gemini-live-1', resumeHandle: null, resumeAt: 0, turns: Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'ai' : 'user', text: 'message ' + i, at: now - ago })), documents: [] });
                tx.oncomplete = res; tx.onerror = () => rej(tx.error);
              };
              r.onerror = () => rej(r.error);
            });
        }"""
        )
        await page.click("#historyBtn")
        await page.wait_for_selector("#history .history-row")
        await page.screenshot(path=str(STORE / "panel-history.png"))
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(200)

        # 3. Settings with MCP bridge
        await page.click("#settingsBtn")
        await page.wait_for_selector("#settings[open]")
        await page.evaluate(
            """() => {
            const note = document.getElementById('keyNote');
            note.textContent = 'Key works — 7 Live models available. Remember to click Save.';
            note.dataset.tone = 'ok'; note.hidden = false;
            const row = document.getElementById('mcpRow');
            row.hidden = false; row.scrollIntoView({ block: 'center' });
        }"""
        )
        await page.wait_for_timeout(200)
        await page.screenshot(path=str(STORE / "panel-settings.png"))

        await ctx.close()
        shutil.rmtree(profile, ignore_errors=True)


async def compose():
    def data(name):
        return "data:image/png;base64," + base64.b64encode((STORE / name).read_bytes()).decode()

    icon = "data:image/png;base64," + base64.b64encode((Path(EXT) / "icons/icon128.png").read_bytes()).decode()

    exe = sorted(glob.glob(os.path.expanduser("~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome")))[-1]
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=exe, args=["--no-sandbox"])
        page = await browser.new_page(viewport={"width": 1280, "height": 800})

        async def card(title, sub, points, image, out):
            html = f"""<html><body style="margin:0;width:1280px;height:800px;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;background:#f4f3ef;color:#1b1a17;display:flex;align-items:center;justify-content:space-between;padding:72px 80px;box-sizing:border-box;">
            <div style="width:560px">
              <div style="display:flex;align-items:center;gap:14px;margin-bottom:28px"><img src="{icon}" style="width:48px;height:48px;border-radius:12px"><span style="font-weight:700;font-size:20px;letter-spacing:-.01em">DeepView</span></div>
              <h1 style="font-size:52px;line-height:1.08;letter-spacing:-.03em;margin:0 0 18px;font-weight:720">{title}</h1>
              <p style="font-size:21px;line-height:1.45;color:#5b574f;margin:0 0 30px">{sub}</p>
              <ul style="margin:0;padding-left:22px;font-size:17px;line-height:1.75;color:#34312c">{''.join(f'<li>{point}</li>' for point in points)}</ul>
            </div>
            <div style="width:400px;height:700px;border-radius:22px;overflow:hidden;box-shadow:0 30px 70px rgba(27,26,23,.22), 0 0 0 1px rgba(27,26,23,.08);background:#fff">
              <img src="{image}" style="width:400px;height:800px;display:block;margin-top:-40px">
            </div></body></html>"""
            await page.set_content(html)
            await page.screenshot(path=str(STORE / out), clip={"x": 0, "y": 0, "width": 1280, "height": 800})

        await card(
            "Talk to your browser.",
            "A live voice assistant that reads the page in front of you and can act on it safely — with your own Gemini API key.",
            ["Live voice conversation with interruption", "Reads shadow DOM, frames and forms", "Observe, Ask or Auto — risky actions always ask", "Stays on your device: no account, no server"],
            data("panel-chat.png"), "screenshot-1-chat.png",
        )
        await card(
            "Chats that remember.",
            "Every conversation and document is kept on this device, so DeepView carries context from one question to the next.",
            ["Resume a chat where you left off", "Re-read documents Gemini wrote", "Download any document or chat as Markdown", "Turn history off or clear it anytime"],
            data("panel-history.png"), "screenshot-2-history.png",
        )
        await card(
            "Bring your own agent.",
            "An MCP bridge lets Claude Desktop, Cursor, opencode and other agents use the same browser tools — with the same safety rules.",
            ["Copy config for Claude/Cursor or opencode", "Same modes, approvals and blocklist", "Works with the tabs you are signed in to", "Local only: 127.0.0.1 with a pairing token"],
            data("panel-settings.png"), "screenshot-3-mcp.png",
        )

        await page.set_viewport_size({"width": 440, "height": 280})
        await page.set_content(f"""<html><body style="margin:0;width:440px;height:280px;background:#1b1a17;color:#fff;font-family:system-ui,sans-serif;display:flex;align-items:center;gap:22px;padding:0 36px;box-sizing:border-box">
          <img src="{icon}" style="width:96px;height:96px;border-radius:24px">
          <div><div style="font-size:40px;font-weight:750;letter-spacing:-.03em">DeepView</div><div style="font-size:17px;color:#d6d1c4;margin-top:6px">Talk to your browser.<br>Live voice · safe actions · MCP</div></div>
        </body></html>""")
        await page.screenshot(path=str(STORE / "promo-440x280.png"))
        await browser.close()


async def main():
    await capture_panels()
    await compose()
    print("store assets:", sorted(p.name for p in STORE.glob("*.png")))


if __name__ == "__main__":
    asyncio.run(main())
