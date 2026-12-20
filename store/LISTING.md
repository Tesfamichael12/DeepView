# Chrome Web Store / Edge Add-ons listing

## Name

DeepView: Live Browser Agent

## Short description (max 132 characters)

Talk to your browser. A live voice assistant that reads any page and acts safely — with your own Gemini key.

## Detailed description

DeepView lives in Chrome's side panel and talks with you in real time. It sees the tab you are on, reads the page the way a careful person would, and can point at things, explain them, review the page or act on it for you.

**Talk naturally**
Press Start and speak, or type. The microphone starts off — turn it on with the microphone button whenever you want to talk, and click again to mute. Gemini Live answers in a natural voice and stops when you interrupt.

**Sees the whole page**
Screenshots are sent only when the page changes. The page text and its controls are read as a compact outline that includes shadow DOM components and embedded frames, so DeepView understands what is actually on screen — forms, prices, tables and all.

**Acts safely**
Choose Observe, Ask or Auto at the top of the panel:

- Observe reads, explains and points. It never clicks, types or navigates.
- Ask asks before it acts. Allow one action, allow a site (remembered in Settings), or deny.
- Auto acts without asking, with an option to still confirm risky actions.

Risky actions — paying, typing passwords, sending, deleting, submitting payment forms — always ask unless you turn that off on purpose. Add sites you never want touched to the blocked list: screenshots, page reading, actions and embedded frames from those sites are all refused.

**Documents and chats**
Anything detailed becomes a formatted document in the panel and Gemini speaks only a short summary. Documents are kept with the chat, can be read back by Gemini, and can be downloaded as Markdown. Every chat is saved on this device so you can continue it later — with a new chat button, delete confirmation and Markdown export.

**Your own agent, your own key**
DeepView is bring-your-own-key: create a free Gemini API key at Google AI Studio and paste it in Settings. The key is stored only in your browser profile and goes only to Google. There is no account, no DeepView server and no tracking.

For people who also use Claude Desktop, Cursor, opencode or another MCP client, the optional **MCP bridge** lets that agent use the same browser tools — with the same modes, approvals and blocked-sites list. The bridge listens on 127.0.0.1 only and requires a pairing token generated for you.

**Optional real browser input**
Turn on *Use real browser input* in Settings to have clicks and hover sent like a real mouse, so file pickers and hover menus work. Chrome asks for the optional debugger permission at that moment and shows its "is debugging this browser" banner.

## Single purpose

DeepView is a browser side-panel assistant that reads the active web page and, with the user's permission, performs actions on it, using the user's own Gemini API key.

## Permissions justification

| Permission | Why it is needed |
| --- | --- |
| `sidePanel` | DeepView's whole interface lives in Chrome's side panel. |
| `tabs` | To know which tab is active, its title and URL, and to switch, open or close tabs the user asks about. |
| `scripting` | To read the page outline and perform actions (clicks, typing, scrolling) at the user's request. |
| `storage` | To keep the user's API key, settings and (when enabled) chat history on this device. |
| `<all_urls>` host permission | DeepView must be able to read and act on whatever normal website the user is viewing; there is no fixed list of supported sites. Browser-internal pages and store pages are refused. |
| `debugger` (optional, off by default) | Requested only when the user turns on "Use real browser input"; sends real mouse input so file pickers and hover menus work. |
| Microphone (browser prompt) | For live voice conversation. The microphone is off at the start of every session until the user turns it on. |

No remote code is loaded: all scripts and libraries are bundled. There are no analytics, ads or developer servers.

## Data disclosures

- **Website content** — the text and structure of the page the user is on, sent to Google's Gemini API (and to the user's local MCP client only if the user turns on the MCP bridge).
- **Audio** — microphone audio while the user has the microphone on, sent to Google's Gemini API.
- **User messages and documents** — what the user says or types and what Gemini answers; chat history is stored locally on the device and can be turned off or cleared.
- **No sale of data, no advertising, no developer collection.**

Privacy policy URL (paste into the store form): https://github.com/Tesfamichael12/DeepView/blob/main/PRIVACY.md

## Store assets (in this folder)

| File | Size | Use |
| --- | --- | --- |
| `screenshot-1-chat.png` | 1280×800 | Screenshot 1 — chat and page assessment |
| `screenshot-2-history.png` | 1280×800 | Screenshot 2 — chat history |
| `screenshot-3-mcp.png` | 1280×800 | Screenshot 3 — MCP bridge and settings |
| `promo-440x280.png` | 440×280 | Small promo tile |
| `panel-*.png` | 400×800 | Raw panel captures used to compose the screenshots |

Regenerate them with `python3 scripts/make_store_assets.py`.
