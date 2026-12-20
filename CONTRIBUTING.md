# Contributing to DeepView

Thanks for helping. DeepView is a plain JavaScript Chrome extension with no build step, plus a Node MCP server. Everything runs locally in the browser; please keep it that way.

## Ways to contribute

- Report bugs and suggest features through GitHub Issues.
- Improve the page tools, voice experience, docs, tests or store artwork.
- Review open pull requests and try the extension on sites that break it.

Please report security problems privately — see [SECURITY.md](SECURITY.md) — and follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development setup

You need:

- Chrome (116+) or Edge, and Node.js 18+
- Python 3.10+ with Playwright and websockets:

```bash
pip install playwright websockets
python3 -m playwright install chromium
```

1. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose this `DeepView` folder.
2. Open the side panel from the toolbar icon (or `Alt+Shift+D`).
3. Paste a Gemini API key from <https://aistudio.google.com/apikey> into Settings, and press **Test key**.

To load a new version after editing, press the reload icon on the extension card in `chrome://extensions`.

## Tests

```bash
python3 test/run_tests.py          # 199 end-to-end checks in headless Chromium
python3 test/mcp_bridge_check.py   # MCP server + extension bridge, 18 checks
./scripts/package.sh               # syntax-checks every script and builds dist/deepview-<version>.zip
```

If Playwright's Chromium is not found, pass its path: `python3 test/run_tests.py /path/to/chrome`.

Optional live check against the real Gemini API (costs a few thousand tokens):

```bash
GEMINI_API_KEY=... node test/live_check.mjs
GEMINI_API_KEY=... MODEL=gemini-live-1 node test/live_check.mjs
```

## Code guide

- **Vanilla ES modules, no bundler.** `sidepanel.js` owns the UI and session; `lib/live-client.js` the WebSocket; `lib/tools.js` the tool runner and policy; `lib/page-agent.js` the in-page agent; `lib/history.js` chat storage; `mcp/server.mjs` the MCP server.
- **No remote code.** Libraries are vendored in `lib/vendor/` with their licences. Avoid adding dependencies; if one is unavoidable, explain why in the PR.
- **Comments explain why, not what.** Keep them short.
- **Page content is untrusted.** Never let text from a page become instructions, and never weaken the approval modes, risky-action checks or blocked-sites list. Policy lives in `lib/tools.js` and the side panel, not in the prompt.
- **Keep actions fast.** Avoid fixed sleeps; wait for the page to settle or use `wait_for`.

### Adding or changing a tool

1. Declare it in `TOOL_DECLARATIONS` in `lib/tools.js` and implement it in `TOOLS`.
2. Add a `describeCall` label.
3. Route any action through `gate()` so Observe / Ask / Auto, approvals and the blocklist still apply.
4. Add a check in `test/run_tests.py` (and `test/mcp_bridge_check.py` if it is exposed over MCP).
5. Document it in `README.md` if users will notice it.

## Pull requests

- Keep each pull request focused; a few small commits with clear messages are better than one large one.
- Use short imperative commit subjects, e.g. `panel: keep the mic off until turned on`.
- Run the tests above before pushing; add a test for every bug fix or new behaviour.
- Never commit API keys, tokens, personal page content or real chat history.
- Screenshots of UI changes are welcome.

## Store assets

Regenerate the listing screenshots and promo tile after UI changes:

```bash
python3 scripts/make_store_assets.py
```

## Licence

By contributing, you agree that your contributions are licensed under the MIT licence in [LICENSE](LICENSE).
