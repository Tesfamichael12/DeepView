# DeepView: Live Browser Agent

[![CI](https://github.com/Tesfamichael12/DeepView/actions/workflows/ci.yml/badge.svg)](https://github.com/Tesfamichael12/DeepView/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/Tesfamichael12/DeepView)](https://github.com/Tesfamichael12/DeepView/releases)

<img src="store/screenshot-1-chat.png" alt="DeepView side panel: a page assessment document and the live assistant" width="720">

A Chrome side-panel assistant built on the Gemini Live API. You talk to it (or type), and it can:

- **See** the active tab through screenshots, sent only when the page changes.
- **Read** the whole page as a compact outline of its text and controls, including shadow DOM and iframes.
- **Remember** each conversation: chats, replies and documents are saved on the device, and reopening old chats keeps the assistant from losing context.
- **Review** any site the user is viewing: assess content, usability, accessibility, clarity or security posture, with concrete findings and suggestions.
- **Act** on the page for you: click, type, fill forms, choose options, press keys, scroll, navigate, and manage tabs.
- **Be driven by other AI apps**: a local MCP server lets Claude Desktop, Cursor, opencode and similar clients use the same browser tools (see below).
- **Point** at things: it can outline an element on the page to show you where something is.

It runs in Chrome and Microsoft Edge. You provide your own Gemini API key, and DeepView talks to nothing else. DeepView is open source under the MIT licence — issues and pull requests are welcome. See the [privacy policy](https://github.com/Tesfamichael12/DeepView/blob/main/PRIVACY.md).

## Setup

1. Open `chrome://extensions` (in Edge, `edge://extensions`), turn on **Developer mode**, click **Load unpacked**, and choose this `DeepView` folder.
2. Click the DeepView toolbar icon (or press `Alt+Shift+D`) to open the side panel.
3. Paste a Gemini API key into Settings. Create one at <https://aistudio.google.com/apikey>. The key is stored in this browser profile only.
4. Press **Start**. The microphone starts **off** by default — click the microphone button in the panel when you want to talk. The first time, a tab opens to ask for microphone access; allow it and the tab closes itself.

## Using it

Talk naturally, or type in the box at the bottom. Some things to try:

- "What is this page about?"
- "Assess this page and tell me what could be improved."
- "Show me where the pricing is."
- "Search this site for wireless headphones."
- "Fill in this form with my name and email."

### What it is allowed to do

The switch at the top of the panel controls actions. The check runs in the extension, so the model cannot talk its way past it.

| Mode | Behaviour |
| --- | --- |
| **Observe** | Reads, explains, scrolls and points. Never clicks, types or navigates. |
| **Ask** (default) | Asks before it acts. "Always on this site" stops the questions for that site until the panel closes. Risky actions are asked about every time. |
| **Auto** | Acts without asking. |

Risky means: typing into password or payment fields, submitting a form that holds payment details, and clicking controls labelled like buy, pay, send, submit, post, delete, confirm or authorize. If you want Auto to keep asking before those, turn on **Settings → In Auto mode, still ask before risky actions**. Approval is always a click in the panel, never voice.

Other controls:

- **Microphone** button: the microphone is off at the start of every session; click the button to turn it on, and click again to mute. Every new session starts with it off. Muting turns the microphone off completely, so the browser's and the system's "microphone in use" indicators go away; you can keep typing while muted. The microphone is also off whenever no session is running or the panel is closed or hidden.
- **Speaker** button: turn spoken replies off and read them instead. Gemini is told, and puts longer answers in the panel.
- **Eye** button: stop or resume sending screenshots. Page reading still works without them.
- **Replies** are rendered as Markdown too, since Gemini sometimes speaks in headings and bullet points.
- **Safety nets**: if Gemini says something is in the panel without having put it there, DeepView asks it for the document once the reply ends. A typed message that gets no reaction at all for 15 seconds is sent once more.
- **Extended Thinking, when it struggles**: if its background step fails, DeepView switches to Gemini 3.8 Live and asks again (unless Gemini had already acted on the page; then it only says so). If it has not answered after 45 seconds, DeepView offers the switch and leaves the choice to you. A "system error" line that Gemini adds after an answer it had already finished is left out, with a note in its place.
- **Documents**: for anything detailed (a step-by-step brief, a comparison, a table) Gemini writes a formatted Markdown card into the panel and speaks only a summary. Every document is kept with the chat and can be read back by Gemini with `read_panel_document`, sent back to it with **Send to Gemini**, or saved to disk with **Download**. **Export .md** in the Chats dialog saves the whole conversation. The Markdown is rendered with [marked](https://marked.js.org) and cleaned with [DOMPurify](https://github.com/cure53/DOMPurify), both bundled in `lib/vendor`; images and raw HTML are never rendered.
- **First run**: a short welcome screen explains the three steps (get a free Gemini key, paste it in Settings, press Start) and links to Google AI Studio. **Test key** in Settings checks a key before you start. If Google rejects the key, hits a limit or is unreachable, the panel says so in plain words with the next step. The last chat comes back when the panel reopens. A chat is continued by resuming the Gemini session while Google's resumption handle is valid (two hours). Once the handle has expired, or if Google no longer recognises it, DeepView starts a fresh session automatically and sends it the most recent turns and the list of documents, so the model does not drift. **Settings → Keep chat history on this device** turns saving off; **Clear chat history** deletes every saved chat.
- **Settings → Copy diagnostics**: a record of recent tool calls, errors and connection events (no API key, page text or typed text). Paste it into a bug report.
- **What DeepView sees**: the last screenshot that was sent.
- **Settings → Sites where DeepView may act without asking**: in Ask mode, ordinary actions on these domains run without a prompt and the choice is remembered; risky actions (pay, send, delete, password fields) still ask.
- **Settings → blocked sites**: domains where screenshots, reading and actions are all refused. That covers subdomains, frames from those sites embedded in other pages, their tabs in `list_tabs`, and links that lead there.
- **Settings → Use real browser input for clicks and hover**: off by default. When turned on (Chrome asks for the optional `debugger` permission), DeepView sends real mouse events instead of scripted ones, so file pickers and hover-only menus work. Chrome shows its “is debugging this browser” banner while it is in use.
- **Settings → Model**: **Gemini Live 1** is the default (tested against the real API: it answers and calls tools). Gemini 4 Live, Gemini 3.8 Live and Gemini 3.8 Live Extended Thinking are also built in, along with legacy models. **Check for new models** asks Google which Live models your API key can use and adds any that are missing from the list.
- **Settings → Thinking depth**: shown for models that take one. Gemini Live 1, Gemini 4 Live and Gemini 3.1 also offer Minimal, the fastest setting. Gemini 3.8 Live Extended Thinking requires a level (Low is the default); plain Gemini 3.8 Live does not accept one.
- **Settings → Share the page's text automatically** (on by default): Gemini gets the text of the page, embedded frames included, when a session starts and whenever the page changes, so it can answer about the page without a tool call first. A very long page is sent up to its first 40,000 characters; Gemini reads the rest with `read_page_text`, which serves 40,000 characters per call.
- **Thinking line**: a spinning star and a shimmering word above the message box while Gemini works out a reply, with the time taken so far and, for Extended Thinking, the title of its current thought. In the header logo the dot circles the lens while Gemini thinks, follows your voice while it listens, and the ring breathes while it speaks.
- **Settings → Appearance**: follow the system, or force light or dark. The panel background is the colour of Chrome's own side-panel header (the strip with the close button), which an extension cannot restyle. If that strip and the panel differ on your machine, pick the matching theme here.

## Use from other AI apps (MCP)

DeepView can be driven by any local MCP client. Turn on **Settings → MCP bridge**, copy the right config — **Copy config (Claude, Cursor…)** uses the `mcpServers` format, **Copy config (opencode)** uses opencode's `mcp` local-server format — give it to your agent and fix the path to `mcp/server.mjs` if needed. While the agent's MCP server is running the panel says **Connected**; when it is stopped (the server lives only while the agent is connected) it goes back to **Waiting for your agent to connect**. The server needs only Node.js (18 or newer): there is nothing to install.

The side panel must stay open while another app is using the browser. Tool calls go through the same tool runner as the voice assistant, so the action mode, approvals, risky-action rule and blocked-sites list apply unchanged; in Ask mode the approval card appears in the panel. Tool results are returned as JSON text, the same `{ result }` / `{ error }` objects the built-in model receives.

The bridge listens on `127.0.0.1` only and requires the pairing token. **Settings → Bridge port** and **Pairing token** must match `DEEPVIEW_PORT` and `DEEPVIEW_TOKEN` in the client configuration. Only apps on this computer can connect; a cloud service cannot reach the bridge.

## How the page is read

Raw HTML is too large to send (a Wikipedia article is over 500,000 characters). Instead `lib/page-agent.js` walks the live DOM and produces an outline, about 20 times smaller, in which every control has a ref:

```
main:
  h1 Fixture Shop
  text Welcome to the fixture page. Free shipping over $50.
  [4] button "Add to cart"
  form "Login":
    [6] input[email] "Email" value="" placeholder="you@example.com" required
    [7] input[password] "Password" value=(hidden, 7 chars)
    [9] select "Plan" selected="Free" options=["Free", "Pro", "Team"]
    [10] button "Sign in"
```

Every page tool also takes an optional `tab_id` (from `list_tabs`), so work can happen in a tab that is not in front.

The model addresses elements by ref (`click("4")`). Long pages are split into parts, `find_in_page` searches the whole outline, and `get_element_html` returns raw HTML for a single element when the outline is not enough. Password and payment field values are never included.

`read_page_text` and the automatic page context also read text inside shadow DOM components, which many modern apps use, and the text of every frame, not only the top document: learning platforms, document viewers and many apps show their content inside an embedded frame. Every call into a page has a 15-second limit, so a frozen page produces an explicit error rather than a silence. After an action, DeepView waits only for the page to go quiet, so a click on an ordinary page returns in about 0.2 seconds; for content that arrives later, the model has `wait_for`, which waits for text or an address to appear.

## Files

| File | Role |
| --- | --- |
| `sidepanel.html/.css/.js` | The panel: session control, transcript, approvals, settings. |
| `lib/live-client.js` | Gemini Live WebSocket client (setup, audio, video, text, tool calls, resumption). |
| `lib/audio.js`, `lib/mic-worklet.js` | Microphone capture at 16 kHz and gapless, interruptible playback. |
| `lib/vision.js` | Screenshot stream with change detection. |
| `lib/tools.js` | Tool declarations, the tool runner, and the approval policy. |
| `lib/page-agent.js` | Injected into the page on demand: outline, refs, and actions. |
| `lib/models.js` | The model list, and what each Live model accepts: thinking levels, blocking or non-blocking tool calls. |
| `lib/history.js` | Chat storage in IndexedDB, on the device only. |
| `mcp/server.mjs` | MCP server over stdio and the localhost bridge, no dependencies. |
| `lib/prompt.js` | The system instruction. |
| `lib/markdown.js`, `lib/vendor/` | Safe Markdown rendering for documents (marked + DOMPurify, MIT / Apache-2.0 / MPL-2.0). |
| `icons/icon.svg`, `icons/icon-small.svg` | Source of the logo, a lens and its point of focus (the small one, drawn heavier, is used for 16 and 32 px); the PNGs are rendered from them. |
| `permission.html/.js` | One-time microphone permission page. |
| `background.js` | Opens the panel from the toolbar icon. |
| `scripts/package.sh` | Builds the store upload zip. |
| `PRIVACY.md` | What is sent where, and what is stored. |
| `LICENSE` | MIT licence. |
| `store/` | Store listing text and screenshot assets. |

Nothing is injected into a page until DeepView reads or acts on it.

## Tests

```
pip install playwright websockets
python3 test/run_tests.py
```

The suite loads the extension in headless Chromium, runs every tool against `test/fixture.html`, then runs a full session against a mock Gemini Live server. `python3 test/mcp_bridge_check.py` checks the MCP server and the extension's bridge end to end. It needs a Chromium build (branded Chrome no longer accepts `--load-extension`); it picks up Playwright's by default, or pass a path as the first argument.

To see what the real model does, run the live check. It uses the extension's own client, tools and prompt, asks one question about a sample course page and prints every message Gemini sends (a few thousand tokens per run):

```
GEMINI_API_KEY=... node test/live_check.mjs
GEMINI_API_KEY=... MODEL=gemini-3.8-live-extended-thinking THINK=high node test/live_check.mjs
```

## Contributing

Contributions are welcome: bug reports, new page tools, docs and tests. Start with [CONTRIBUTING.md](CONTRIBUTING.md) for the development setup and test commands, read the [Code of Conduct](CODE_OF_CONDUCT.md), and report security issues privately as described in [SECURITY.md](SECURITY.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## Packaging

```
./scripts/package.sh
```

The script checks every script for syntax errors, then writes `dist/deepview-<version>.zip`. The zip holds only the files the extension runs (no tests and no sources for the icons). Upload it to the Chrome Web Store or Edge Add-ons. Both stores ask for a privacy policy; [PRIVACY.md](PRIVACY.md) is written for that. To release a new version, raise `version` in `manifest.json` first.

## Known limits

- **Extended Thinking can be slow or unavailable.** It hands harder questions to a background reasoning step, which can take a minute or more per step and may fail with some API keys. If that step fails, DeepView switches to Gemini 3.8 Live and asks again when appropriate; if it is slow, DeepView offers the switch after 45 seconds. You can switch back to Extended Thinking in Settings later.
- **The automated suite talks to a mock Gemini server.** It verifies the extension's own behaviour; what the live model actually does is checked with `test/live_check.mjs` against the real API.
- **Clicks and keys are scripted events**, not real input. That covers ordinary sites, but not file pickers, menus that open only on CSS `:hover`, drag and drop, or canvas apps such as Google Docs. Using `chrome.debugger` for input would fix this at the cost of Chrome's "is debugging this browser" banner.
- **Speaker echo interrupts Gemini.** Whenever Gemini hears sound it stops what it is doing, including a tool call in progress. Without headphones its own voice can come back through the microphone and do this. While a tool runs the microphone sends silence, so a page read can no longer be cut off this way; during speech, headphones still help.
- **PDFs** open in Chrome's viewer, whose text extensions cannot read; Gemini sees them only through screenshots.
- **Browser-internal pages** (`chrome://`, the Web Store) cannot be read or controlled by any extension.
- **The API key travels in the WebSocket URL**, which is how the Live API authenticates a browser client. It is stored only in this browser profile and sent only to Google. For a multi-user deployment, use a backend that issues short-lived tokens instead.
- **Gemini 4 Live** accepted the session setup in a live check but did not return audio to this client; Gemini Live 1 does and is the default.
- **Free-tier quotas** on Google's Gemini API vary by account and model (requests per minute and per day). When a limit is reached the panel says so; wait a moment, choose another model, or use another API key.
- **Web pages can try to instruct the model** (prompt injection). The approval modes, the risky-action rule and the blocked-sites list limit what such text can cause, but Auto mode acts on any page without a prompt. Use Ask on sites that show other people's content, such as webmail.
