// The side panel page owns the Gemini session, audio and tools. The service
// worker only makes the toolbar icon (and its shortcut) open that panel.
const openPanelOnClick = () =>
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) => console.error('[DeepView] setPanelBehavior failed:', error));

chrome.runtime.onInstalled.addListener(openPanelOnClick);
chrome.runtime.onStartup.addListener(openPanelOnClick);
