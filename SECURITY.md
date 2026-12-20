# Security policy

## Supported versions

The latest release on `main` (currently 1.2.x) receives fixes. Older versions are not maintained.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem. Report it privately with GitHub's private vulnerability reporting:

1. Open <https://github.com/Tesfamichael12/DeepView/security/advisories/new>
2. Describe what you found, who it affects and how to reproduce it.
3. Include the extension version, browser version and, if relevant, the page or tool involved.

You should get a reply within a few days. Please give the maintainer a reasonable window to ship a fix before publishing details. There is no bug bounty.

Never include real API keys, passwords, private page content or chat history in a report — use placeholders.

## What is in scope

- The extension (`sidepanel.js`, `lib/`, `permission.js`, `background.js`, `manifest.json`)
- The MCP server and bridge (`mcp/server.mjs`)
- Prompt-injection defences, approval modes, risky-action checks and the blocked-sites list
- The packaging script and release zip

Out of scope: Google's Gemini API itself, vulnerabilities in third-party websites, and issues that require the attacker to already control the user's browser profile.

## Design notes

- DeepView has no server of its own. The API key is stored in `chrome.storage.local` and sent only to Google's Gemini API.
- The MCP bridge listens on `127.0.0.1` only, requires the pairing token, and runs every call through the same tool runner (modes, approvals, blocklist) as the voice assistant.
- Page content is always treated as untrusted data, never instructions.
- Password and payment field values, and hidden inputs in `get_element_html`, are never sent to the model.
- Real browser input (`debugger` permission) is optional and off by default.
- The panel's debug handle is hidden unless the page is opened with `?tab=` or `?debug=1`.
