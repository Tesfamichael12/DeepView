// Streams downscaled JPEG screenshots of the active tab, but only when the
// picture actually changed, so an idle page costs no tokens.

import { hostOf, isBlockedHost, isRestrictedUrl } from './tools.js';

const MAX_EDGE = 1280;
const SIGNATURE_SIZE = 24;
const CHANGE_THRESHOLD = 2.5; // mean per-channel difference, 0..255

export class Vision {
  // resolveTab(): the tab to capture.
  // getBlocklist(): hosts that must never be captured.
  // onFrame(base64Jpeg): a new frame worth sending.
  // onPreview(dataUrl | null, state): state is 'live' | 'blocked' | 'unavailable'.
  constructor({ resolveTab, getBlocklist, onFrame, onPreview }) {
    this.resolveTab = resolveTab;
    this.getBlocklist = getBlocklist;
    this.onFrame = onFrame;
    this.onPreview = onPreview || (() => {});
    this.timer = null;
    this.busy = false;
    this.lastSignature = null;
    this.lastTabId = null;
    this.canvas = document.createElement('canvas');
    this.small = document.createElement('canvas');
    this.small.width = this.small.height = SIGNATURE_SIZE;
  }

  start(intervalMs) {
    this.stop();
    // captureVisibleTab is limited to two calls per second.
    this.timer = setInterval(() => this.capture(), Math.max(1000, intervalMs));
    this.capture(true);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.lastSignature = null;
    this.lastTabId = null;
  }

  get running() {
    return this.timer !== null;
  }

  async capture(force = false) {
    if (this.busy || !this.running) return;
    this.busy = true;
    try {
      const tab = await this.resolveTab();
      if (!tab || isRestrictedUrl(tab.url)) {
        this.resetSignature();
        return this.onPreview(null, 'unavailable');
      }
      if (isBlockedHost(hostOf(tab.url), this.getBlocklist())) {
        this.resetSignature();
        return this.onPreview(null, 'blocked');
      }
      // A blocked site embedded in an allowed page would still be in the
      // picture, so such a page is not captured at all.
      if (await this.hasBlockedFrame(tab)) {
        this.resetSignature();
        return this.onPreview(null, 'blocked');
      }
      // A new tab always gets a fresh frame, even if its first screenshot
      // happens to look like the previous tab's last one.
      if (tab.id !== this.lastTabId) {
        this.lastTabId = tab.id;
        this.lastSignature = null;
        force = true;
      }

      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 85 });
      const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob());
      const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
      this.canvas.width = Math.round(bitmap.width * scale);
      this.canvas.height = Math.round(bitmap.height * scale);
      this.canvas.getContext('2d').drawImage(bitmap, 0, 0, this.canvas.width, this.canvas.height);

      const smallContext = this.small.getContext('2d', { willReadFrequently: true });
      smallContext.drawImage(bitmap, 0, 0, SIGNATURE_SIZE, SIGNATURE_SIZE);
      bitmap.close();
      const signature = smallContext.getImageData(0, 0, SIGNATURE_SIZE, SIGNATURE_SIZE).data;

      if (!force && this.lastSignature && !this.differs(signature, this.lastSignature)) return;
      this.lastSignature = signature;
      const frame = this.canvas.toDataURL('image/jpeg', 0.7);
      this.onPreview(frame, 'live');
      this.onFrame(frame.slice(frame.indexOf(',') + 1));
    } catch {
      // The tab is mid-navigation, being dragged, or not capturable right now.
    } finally {
      this.busy = false;
    }
  }

  resetSignature() {
    this.lastSignature = null;
    this.lastTabId = null;
  }

  // Looks at the addresses of the frames embedded in the top page. The page
  // itself is allowed to be read here (it is not blocked), and a page that
  // cannot be scripted has no frames to worry about.
  async hasBlockedFrame(tab) {
    try {
      const [entry] = await chrome.scripting.executeScript({
        target: { tabId: tab.id, frameIds: [0] },
        func: () => [...document.querySelectorAll('iframe, frame')].map((frame) => frame.getAttribute('src') || ''),
      });
      return (entry?.result || []).some((src) => /^https?:/i.test(src) && isBlockedHost(hostOf(src), this.getBlocklist()));
    } catch {
      return false;
    }
  }

  differs(a, b) {
    let total = 0;
    for (let i = 0; i < a.length; i += 4) {
      total += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    }
    return total / ((a.length / 4) * 3) > CHANGE_THRESHOLD;
  }
}
