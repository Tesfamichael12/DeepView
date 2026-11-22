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
  }

  get running() {
    return this.timer !== null;
  }

  async capture(force = false) {
    if (this.busy || !this.running) return;
    this.busy = true;
    try {
      const tab = await this.resolveTab();
      if (!tab || isRestrictedUrl(tab.url)) return this.onPreview(null, 'unavailable');
      if (isBlockedHost(hostOf(tab.url), this.getBlocklist())) return this.onPreview(null, 'blocked');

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

  differs(a, b) {
    let total = 0;
    for (let i = 0; i < a.length; i += 4) {
      total += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    }
    return total / ((a.length / 4) * 3) > CHANGE_THRESHOLD;
  }
}
