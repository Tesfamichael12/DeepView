# DeepView privacy policy

DeepView has no server of its own. While a session is running, it sends data to one place only: Google's Gemini Live API, using an API key you provide. Nothing goes to the developer, and there are no analytics, ads, or tracking.

## What is sent to Google, and when

DeepView sends the following only while a session is running, meaning after you press **Start** and until you press **Stop** or close the side panel:

- **Microphone audio**, while the microphone is unmuted and the panel is open. Muting, stopping, or closing the panel turns the microphone off completely.
- **Screenshots of the active tab**, when screen sharing is on (the eye button). A screenshot is sent only when the page looks different from the last one. **What DeepView sees** in the panel shows the latest one.
- **Text from the active tab**, sent when the session starts and whenever the page changes. You can turn this off under **Settings → Share the page's text automatically**. With it off, page text is sent only when Gemini reads the page to answer you.
- **What you type** in the panel.

Password fields and payment fields are never included as values. Sites on your **blocked sites** list are never captured, read, or acted on.

Google handles this data under the [Gemini API terms](https://ai.google.dev/gemini-api/terms) for the account that owns your API key.

## What is stored on your device

DeepView stores these in your browser profile (`chrome.storage.local`):

- your API key, which is sent only to Google, to open a session
- your settings: model, voice, mode, theme, blocked sites, and toggles

The conversation, the screenshots, and the diagnostics record exist only while the panel is open. Closing the panel discards them. **Copy diagnostics** copies a record of events to your clipboard only when you click it. That record holds tool names, errors, connection events, and the first few lines of each of Gemini's spoken replies. It never includes your API key, the page text DeepView reads, or anything you typed.

## Acting on pages

DeepView acts on the page (clicking, typing, navigating) only because Gemini asked it to while doing what you requested. The mode at the top of the panel decides what it may do without asking:

- **Observe:** never acts.
- **Ask:** asks before acting, unless you allowed the site for the rest of the session.
- **Auto:** acts without asking.

## Permissions

| Permission | Why |
| --- | --- |
| `sidePanel` | DeepView lives in the side panel. |
| `tabs`, `activeTab` | To know which tab you are on, and to take screenshots of it. |
| `scripting`, all sites | To read the page and act on it, on whatever site you use DeepView. |
| `storage` | To keep your API key and settings. |
| Microphone (asked separately) | So you can talk to it. |

## Removing your data

To delete everything DeepView stored, uninstall the extension, or clear the API key in its Settings. To manage data held by Google, use the Google account that owns your API key.
