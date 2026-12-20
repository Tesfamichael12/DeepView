# DeepView privacy policy

_Last updated: 20 December 2026_

DeepView has no server of its own. While a session is running, it sends data to one place only: Google's Gemini Live API, using an API key you provide. Nothing goes to the developer, and there are no analytics, ads, or tracking.

## What is sent to Google, and when

DeepView sends the following only while a session is running, meaning after you press **Start** and until you press **Stop** or close the side panel:

- **Microphone audio**, while the microphone is unmuted and the panel is open. Muting, stopping, or closing the panel turns the microphone off completely.
- **Screenshots of the active tab**, when screen sharing is on (the eye button). A screenshot is sent only when the page looks different from the last one. **What DeepView sees** in the panel shows the latest one.
- **Text from the active tab**, sent when the session starts and whenever the page changes. You can turn this off under **Settings → Share the page's text automatically**. With it off, page text is sent only when Gemini reads the page to answer you.
- **What you type** in the panel.
- **Your API key**, to Google's model list, when you click **Check for new models** or **Test key** in Settings. This asks which Live models the key can use.

Password fields and payment fields are never included as values. Sites on your **blocked sites** list are never captured, read, or acted on.

Google handles this data under the [Gemini API terms](https://ai.google.dev/gemini-api/terms) for the account that owns your API key.

## What is stored on your device

DeepView stores settings in your browser profile (`chrome.storage.local`):

- your API key, which is sent only to Google, to open a session
- your settings: model, voice, mode, theme, blocked and allowed sites, whether real browser input is on, whether the welcome screen was seen, the MCP bridge port and pairing token, and toggles

It also keeps chat history on the device, in IndexedDB, while **Settings → Keep chat history on this device** is on (the default): the chats you have had, what you said and what Gemini answered, the documents Gemini wrote in the panel, and the last chat that was open. Page text, screenshots, and values typed into web pages are not saved in chat history. Chat history stays in this browser profile; it is not sent anywhere. **Clear chat history** in Settings deletes every saved chat, and turning the setting off stops new chats from being saved.

Screenshots and the diagnostics record exist only while the panel is open. Closing the panel discards them. **Copy diagnostics** copies a record of events to your clipboard only when you click it. That record holds tool names, errors, connection events, and the first 240 characters of each of Gemini's spoken replies. It never includes your API key, the page text DeepView reads, or anything you typed.

## MCP bridge (other AI apps)

The MCP bridge is off by default. When it is on, apps running on your computer can send DeepView tool calls through a local bridge on `127.0.0.1` that requires your pairing token. DeepView answers those calls with the same tools, modes, approvals and blocked-sites list as the voice assistant. Data DeepView sends to such an app is chosen by that app's requests and may then be sent by that app to its own AI provider under that provider's terms; DeepView itself sends nothing to the developer.

## Acting on pages

DeepView acts on the page (clicking, typing, navigating) only because Gemini asked it to while doing what you requested. The mode at the top of the panel decides what it may do without asking:

- **Observe:** never acts.
- **Ask:** asks before acting, unless you chose **Always on this site** or listed the domain under **Sites where DeepView may act without asking**. Risky actions (payments, passwords, sending, deleting) still ask unless you are in Auto.
- **Auto:** acts without asking.

With **Use real browser input for clicks and hover** turned on, clicks and hover are sent as real browser input through Chrome's debugger interface (the optional `debugger` permission, asked for only when you turn it on). Chrome then shows its “is debugging this browser” banner. The setting is off by default.

## Permissions

| Permission | Why |
| --- | --- |
| `sidePanel` | DeepView lives in the side panel. |
| `tabs`, `activeTab` | To know which tab you are on, and to take screenshots of it. |
| `scripting`, all sites | To read the page and act on it, on whatever site you use DeepView. |
| `storage` | To keep your API key and settings. |
| `debugger` (optional, off by default) | Only if you turn on real browser input, so clicks and hover can open file pickers and hover menus. |
| Microphone (asked separately) | So you can talk to it; the microphone is off until you turn it on. |

## Removing your data

To delete everything DeepView stored, uninstall the extension, or use **Clear chat history** and clear the API key in its Settings. To manage data held by Google, use the Google account that owns your API key.
