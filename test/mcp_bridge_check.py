#!/usr/bin/env python3
"""End-to-end check of the MCP server and the extension's MCP bridge.

Starts mcp/server.mjs over stdio, loads the extension in headless Chromium
with the bridge turned on, and makes tool calls the way an MCP client would.

Usage: python3 test/mcp_bridge_check.py
"""
import asyncio
import glob
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.async_api import async_playwright

TEST_DIR = Path(__file__).resolve().parent
EXTENSION_DIR = TEST_DIR.parent
TOKEN = "test-pairing-token"
results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok)))
    print(("  ok    " if ok else "  FAIL  ") + name + (f"  -- {detail}" if detail and not ok else ""))


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def find_chromium():
    if os.environ.get("CHROMIUM"):
        return os.environ["CHROMIUM"]
    found = sorted(glob.glob(os.path.expanduser("~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome")))
    if not found:
        sys.exit("No Chromium found. Set CHROMIUM or install Playwright's Chromium.")
    return found[-1]


class FixtureHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        file = TEST_DIR / self.path.split("?")[0].lstrip("/")
        if not file.is_file() or file.suffix != ".html":
            return self.send_error(404)
        body = file.read_text().replace("__PORT__", str(self.server.server_address[1])).encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class McpClient:
    """Speaks newline-delimited JSON-RPC to mcp/server.mjs."""

    def __init__(self, port):
        env = {**os.environ, "DEEPVIEW_TOKEN": TOKEN, "DEEPVIEW_PORT": str(port)}
        self.proc = subprocess.Popen(
            ["node", str(EXTENSION_DIR / "mcp" / "server.mjs")],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
            env=env,
        )
        self.next_id = 1
        self.lines = []
        self.reader = threading.Thread(target=self._read, daemon=True)
        self.reader.start()

    def _read(self):
        for line in self.proc.stdout:
            self.lines.append(line)

    async def request(self, method, params=None, timeout=25):
        request_id = self.next_id
        self.next_id += 1
        message = {"jsonrpc": "2.0", "id": request_id, "method": method}
        if params is not None:
            message["params"] = params
        self.proc.stdin.write(json.dumps(message) + "\n")
        self.proc.stdin.flush()
        for _ in range(int(timeout / 0.05)):
            for raw in list(self.lines):
                try:
                    answer = json.loads(raw)
                except json.JSONDecodeError:
                    continue
                if answer.get("id") == request_id:
                    self.lines.remove(raw)
                    return answer
            await asyncio.sleep(0.05)
        raise TimeoutError(f"no answer to {method}")

    def close(self):
        self.proc.terminate()
        try:
            self.proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            self.proc.kill()


async def main():
    port = free_port()
    client = McpClient(port)

    init = await client.request("initialize", {"protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": {"name": "check", "version": "1"}})
    check("initialize answers with tools capability", init.get("result", {}).get("capabilities", {}).get("tools") is not None and init["result"]["serverInfo"]["name"] == "deepview", json.dumps(init)[:200])
    client.proc.stdin.write(json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}) + "\n")
    client.proc.stdin.flush()

    listed = await client.request("tools/list")
    tools = listed.get("result", {}).get("tools", [])
    check("tools/list exposes the browser tools", len(tools) == 22 and any(t["name"] == "get_page_snapshot" for t in tools), f"{len(tools)} tools")
    check("tool schemas are JSON Schema (lower-case types)", all(t["inputSchema"].get("type") == "object" for t in tools) and any(t["inputSchema"].get("properties", {}).get("part", {}).get("type") == "integer" for t in tools if t["name"] == "read_page_text"), json.dumps(next(t for t in tools if t["name"] == "read_page_text"))[:300])

    offline = await client.request("tools/call", {"name": "get_page_snapshot", "arguments": {}})
    check("a call before the extension connects is an error, not a hang", offline.get("result", {}).get("isError") is True and "not connected" in offline["result"]["content"][0]["text"], json.dumps(offline)[:200])
    unknown = await client.request("tools/call", {"name": "no_such_tool", "arguments": {}})
    check("an unknown tool is reported as an error", unknown.get("result", {}).get("isError") is True)

    http = ThreadingHTTPServer(("127.0.0.1", 0), FixtureHandler)
    threading.Thread(target=http.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{http.server_address[1]}"

    async with async_playwright() as p:
        profile = tempfile.mkdtemp(prefix="deepview-mcp-")
        context = await p.chromium.launch_persistent_context(
            profile,
            headless=False,
            executable_path=find_chromium(),
            args=[
                "--headless=new",
                f"--disable-extensions-except={EXTENSION_DIR}",
                f"--load-extension={EXTENSION_DIR}",
                "--no-sandbox",
            ],
        )
        worker = context.service_workers[0] if context.service_workers else await context.wait_for_event("serviceworker")
        extension_id = worker.url.split("/")[2]
        await worker.evaluate(
            "(settings) => chrome.storage.local.set(settings)",
            {
                "apiKey": "test-key",
                "mode": "auto",
                "vision": False,
                "autoContext": False,
                "history": False,
                "mcpBridge": True,
                "mcpToken": TOKEN,
                "mcpPort": port,
            },
        )
        fixture = await context.new_page()
        await fixture.goto(f"{base}/fixture.html")
        tab_id = await worker.evaluate("async () => (await chrome.tabs.query({ url: '*://127.0.0.1/*' }))[0].id")
        panel = await context.new_page()
        errors = []
        panel.on("pageerror", lambda error: errors.append(str(error)))
        await panel.goto(f"chrome-extension://{extension_id}/sidepanel.html?tab={tab_id}")
        for _ in range(120):
            if await panel.evaluate("() => !!globalThis.deepview && deepview.bridge.connected"):
                break
            await asyncio.sleep(0.05)
        check("the panel connects to the MCP bridge", await panel.evaluate("() => deepview.bridge.connected"))
        note = await panel.evaluate("() => document.getElementById('mcpNote').textContent")
        check("the panel shows the bridge as connected, not waiting", "Connected" in note and "Waiting" not in note, note)

        async def call(name, args=None):
            started = time.perf_counter()
            answer = await client.request("tools/call", {"name": name, "arguments": args or {}})
            elapsed = (time.perf_counter() - started) * 1000
            print(f"        {name}: {elapsed:.0f} ms")
            return answer, elapsed

        answer, snapshot_ms = await call("get_page_snapshot")
        text = answer.get("result", {}).get("content", [{}])[0].get("text", "")
        check("get_page_snapshot runs in the browser and returns JSON", not answer["result"].get("isError") and "Fixture Shop" in text, text[:200])
        check("a snapshot over MCP is fast", snapshot_ms < 500, f"{snapshot_ms:.0f} ms")

        find_answer, find_ms = await call("find_in_page", {"query": "shipping"})
        find_text = find_answer.get("result", {}).get("content", [{}])[0].get("text", "")
        check("find_in_page works over MCP", not find_answer["result"].get("isError") and "matches" in find_text and "Free shipping" in find_text, find_text[:200])

        read_answer, read_ms = await call("read_page_text")
        read_text = read_answer.get("result", {}).get("content", [{}])[0].get("text", "")
        check("read_page_text works over MCP", not read_answer["result"].get("isError") and "Welcome to the fixture page" in read_text, read_text[:200])

        waited_answer, waited_ms = await call("wait_for", {"text": "Fixture Shop", "timeout": 2})
        check("wait_for works over MCP", not waited_answer["result"].get("isError") and "ready" in waited_answer["result"]["content"][0]["text"], json.dumps(waited_answer)[:200])

        outline = json.loads(text).get("page", "")
        match = re.search(r'\[([\d:]+)\] button "Add to cart"', outline)
        clicked, click_ms = await call("click", {"ref": match.group(1)})
        clicked_text = clicked.get("result", {}).get("content", [{}])[0].get("text", "")
        check("click acts on the page and reports the result", not clicked["result"].get("isError") and "Items in cart: 1" in clicked_text and await fixture.evaluate("document.getElementById('count').textContent") == "1", clicked_text[:200])
        check("a click over MCP is fast", click_ms < 1000, f"{click_ms:.0f} ms")

        missing = await client.request("tools/call", {"name": "click", "arguments": {"ref": "9999"}})
        check("a tool error comes back as an MCP error", missing.get("result", {}).get("isError") is True and "No element with ref" in missing["result"]["content"][0]["text"], json.dumps(missing)[:200])

        # The blocklist still applies to MCP calls.
        await panel.evaluate("() => { deepview.state.settings.blocklist = ['127.0.0.1']; }")
        blocked = await client.request("tools/call", {"name": "get_page_snapshot", "arguments": {}})
        check("the blocked-sites list applies to MCP calls", blocked.get("result", {}).get("isError") is True and "blocked" in blocked["result"]["content"][0]["text"], json.dumps(blocked)[:200])
        await panel.evaluate("() => { deepview.state.settings.blocklist = []; }")

        # A read-only tool needs no session, and nothing is shown as a Gemini turn.
        check("MCP work does not start a voice session or log Gemini replies", not await panel.evaluate("() => deepview.state.active") and await panel.locator(".msg.ai").count() == 0)
        check("no errors in the panel", not errors, "; ".join(errors)[:300])

        await context.close()
        shutil.rmtree(profile, ignore_errors=True)

    client.close()
    http.shutdown()
    failed = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    asyncio.run(main())
