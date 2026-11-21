// Collects microphone samples into fixed-size 16-bit PCM chunks. The audio
// context already runs at the target rate, so no resampling happens here.
class PcmCapture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.size = options.processorOptions?.chunkSamples || 800;
    this.chunk = new Int16Array(this.size);
    this.filled = 0;
    this.energy = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      const sample = Math.max(-1, Math.min(1, channel[i]));
      this.chunk[this.filled++] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      this.energy += sample * sample;
      if (this.filled === this.size) {
        const pcm = this.chunk.buffer;
        this.port.postMessage({ pcm, level: Math.sqrt(this.energy / this.size) }, [pcm]);
        this.chunk = new Int16Array(this.size);
        this.filled = 0;
        this.energy = 0;
      }
    }
    return true;
  }
}

registerProcessor('pcm-capture', PcmCapture);
