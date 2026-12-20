# Changelog

All notable changes to DeepView are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [semantic versioning](https://semver.org/).

## [1.2.1] — 2026-12-20

### Changed

- Privacy policy now links directly to the public repository file in the welcome screen, Settings, store listing and README.
- Added `homepage_url` pointing to the GitHub repository.

### Added

- `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `CHANGELOG.md`, issue and pull-request templates, and a GitHub Actions CI workflow.

## [1.2.0] — 2026-12-20

### Added

- First-run welcome screen with three setup steps and a privacy-policy link.
- **Test key** button in Settings, and friendly error messages for invalid keys, quota limits, unknown models and network failures.
- Persistent **allowed sites** list (Ask mode acts without prompting there; risky actions still ask). “Always on this site” now survives restarts.
- Optional **real browser input** for clicks and hover via the `debugger` permission (off by default) so file pickers and hover menus work.
- **MCP config copy buttons** for Claude Desktop / Cursor (`mcpServers`) and opencode (`mcp` local server) formats.
- Download button for panel documents and **Export .md** for chats.
- `LICENSE` (MIT), `store/` listing text and screenshots, `PUBLISHING.md`, `scripts/make_store_assets.py`.
- `homepage_url` and publishing metadata.

### Changed

- **Gemini Live 1** is now the default model (verified against the real API, including tool calls). Gemini 4 Live remains selectable.
- Manifest: removed unused `activeTab`; added optional `debugger` permission.
- Debug handle (`globalThis.deepview`) is only exposed with `?tab=` or `?debug=1`.

## [1.1.7] — 2026-12-20

### Changed

- The MCP waiting message names the bridge port and explains how to start the agent's MCP server.

## [1.1.6] — 2026-12-20

### Changed

- **Microphone off by default**: every session starts muted; click the mic button to talk. Stopping a session resets it.
- Clearer MCP settings text and connection status. Fixed the server wrongly reporting “not connected” during long approval waits.

## [1.1.5] — 2026-12-20

### Fixed

- Chat-history delete icon is now an SVG cross, centered exactly in its button.

## [1.1.4] — 2026-12-20

### Added

- Appearance (Light / Dark / System) previews instantly when picked, with a note that Save keeps it; cancelling restores the saved theme.

## [1.1.3] — 2026-12-19

### Changed

- Chat history: taller scrollable list, single-line rows with smaller titles and right-aligned message count and relative time, and inline delete confirmation.

## [1.1.2] — 2026-12-19

### Fixed

- Reopening a chat whose Gemini resumption handle has expired no longer fails with “BidiGenerateContent session not found”; DeepView starts a fresh session and sends the recent turns and documents.
- The client fails fast on explicit server errors instead of waiting for the setup timeout.

## [1.1.1] — 2026-12-19

### Fixed

- Chat history titles, relative times and document-only titles; cleaner history rows.

## [1.1.0] — 2026-12-19

### Added

- **Gemini Live 1** and **Gemini 4 Live** in the model selector, plus **Check for new models** to list Live models available to the user's key.
- **Chat history** stored locally (IndexedDB): continue chats, new chat, delete, restore on reopen.
- **Documents** can be read back by Gemini (`read_panel_document`) and sent back for another look.
- **MCP server** (`mcp/server.mjs`) and localhost bridge so Claude Desktop, Cursor, opencode and other MCP clients can use DeepView's browser tools with the same modes, approvals and blocklist.
- `wait_for` tool and optional `tab_id` on every page tool.
- Faster actions: removed fixed delays; a click went from ~724 ms to ~195 ms.
- Shadow DOM text included in page reading.
- Screenshots are refused when an allowed page embeds a frame from a blocked site.
- Assessment guidance in the system prompt.

### Changed

- Tighter Markdown link validation; page-context change detection uses a text hash.

## [1.0.0] — 2026-12-01

### Added

- First public release: Gemini Live voice assistant in the side panel, page outline and text reading (frames included), click/type/fill/select/press/scroll/navigate/tab tools, Observe / Ask / Auto modes, risky-action checks, blocked sites, screenshots on change, Markdown documents in the panel, privacy policy, store packaging.

[1.2.1]: https://github.com/Tesfamichael12/DeepView/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/Tesfamichael12/DeepView/compare/v1.1.7...v1.2.0
[1.1.7]: https://github.com/Tesfamichael12/DeepView/compare/v1.1.6...v1.1.7
[1.1.6]: https://github.com/Tesfamichael12/DeepView/compare/v1.1.5...v1.1.6
[1.1.5]: https://github.com/Tesfamichael12/DeepView/compare/v1.1.4...v1.1.5
[1.1.4]: https://github.com/Tesfamichael12/DeepView/compare/v1.1.3...v1.1.4
[1.1.3]: https://github.com/Tesfamichael12/DeepView/compare/v1.1.2...v1.1.3
[1.1.2]: https://github.com/Tesfamichael12/DeepView/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/Tesfamichael12/DeepView/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/Tesfamichael12/DeepView/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/Tesfamichael12/DeepView/releases/tag/v1.0.0
