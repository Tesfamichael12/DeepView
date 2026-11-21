// Microphone capture (16 kHz PCM chunks) and gapless playback of the model's
// PCM audio, with the ability to cut playback the moment the user interrupts.

export function bufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function base64ToBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export class MicCapture {
  // onChunk(arrayBuffer, sampleRate), onLevel(0..1)
  constructor({ onChunk, onLevel }) {
    this.onChunk = onChunk;
    this.onLevel = onLevel || (() => {});
    this.muted = false;
    this.stream = null;
    this.context = null;
  }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    // Asking for a 16 kHz context makes Chrome resample the microphone with a
    // proper filter, instead of decimating by hand in the worklet.
    this.context = new AudioContext({ sampleRate: 16000 });
    await this.context.audioWorklet.addModule(chrome.runtime.getURL('lib/mic-worklet.js'));
    const sampleRate = this.context.sampleRate;
    this.source = this.context.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(this.context, 'pcm-capture', {
      processorOptions: { chunkSamples: Math.round(sampleRate / 20) }, // 50 ms
    });
    this.node.port.onmessage = (event) => {
      if (this.muted) return this.onLevel(0);
      this.onLevel(event.data.level);
      this.onChunk(event.data.pcm, sampleRate);
    };
    // The graph only runs while it reaches the destination; keep it silent.
    this.sink = this.context.createGain();
    this.sink.gain.value = 0;
    this.source.connect(this.node).connect(this.sink).connect(this.context.destination);
  }

  setMuted(muted) {
    this.muted = muted;
    this.stream?.getAudioTracks().forEach((track) => (track.enabled = !muted));
  }

  stop() {
    if (this.node) this.node.port.onmessage = null;
    this.source?.disconnect();
    this.node?.disconnect();
    this.sink?.disconnect();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.context?.close().catch(() => {});
    this.stream = this.context = this.source = this.node = this.sink = null;
  }
}

export class PcmPlayer {
  // onStateChange(isPlaying)
  constructor({ onStateChange } = {}) {
    this.onStateChange = onStateChange || (() => {});
    this.context = null;
    this.sources = new Set();
    this.nextStart = 0;
  }

  // Call from a user gesture so the context is allowed to make sound.
  prepare() {
    if (!this.context) this.context = new AudioContext();
    if (this.context.state === 'suspended') this.context.resume().catch(() => {});
  }

  play(arrayBuffer, sampleRate = 24000) {
    this.prepare();
    const pcm = new Int16Array(arrayBuffer, 0, Math.floor(arrayBuffer.byteLength / 2));
    if (!pcm.length) return;
    const samples = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) samples[i] = pcm[i] / 32768;
    const buffer = this.context.createBuffer(1, samples.length, sampleRate);
    buffer.copyToChannel(samples, 0);

    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.context.destination);
    // Chunks are scheduled back to back on the audio clock, so there are no
    // gaps or clicks between them.
    const startAt = Math.max(this.nextStart, this.context.currentTime + 0.03);
    source.start(startAt);
    this.nextStart = startAt + buffer.duration;

    if (!this.sources.size) this.onStateChange(true);
    this.sources.add(source);
    source.onended = () => {
      this.sources.delete(source);
      if (!this.sources.size) this.onStateChange(false);
    };
  }

  // Drop everything queued and playing (the user started talking).
  flush() {
    const wasPlaying = this.sources.size > 0;
    for (const source of this.sources) {
      source.onended = null;
      try {
        source.stop();
      } catch { /* not started yet */ }
    }
    this.sources.clear();
    this.nextStart = 0;
    if (wasPlaying) this.onStateChange(false);
  }

  // Short two-note cue, used when an approval is waiting for the user.
  chime() {
    this.prepare();
    const now = this.context.currentTime;
    [660, 880].forEach((frequency, i) => {
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0, now + i * 0.12);
      gain.gain.linearRampToValueAtTime(0.08, now + i * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.2);
      osc.connect(gain).connect(this.context.destination);
      osc.start(now + i * 0.12);
      osc.stop(now + i * 0.12 + 0.22);
    });
  }

  close() {
    this.flush();
    this.context?.close().catch(() => {});
    this.context = null;
  }
}
