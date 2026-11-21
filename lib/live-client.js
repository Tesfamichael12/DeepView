// Minimal client for the Gemini Live API (BidiGenerateContent over WebSocket).
// Protocol reference: https://ai.google.dev/api/live

const DEFAULT_ENDPOINT =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const SETUP_TIMEOUT_MS = 15000;

function explainClose(event) {
  if (event.reason) return event.reason;
  if (event.code === 1006) return 'The connection dropped. Check your network and API key.';
  return `Connection closed (code ${event.code}).`;
}

export class LiveClient {
  // options: { apiKey, model, voice, thinkingLevel, systemInstruction, tools, resumeHandle, endpoint }
  // handlers: onAudio(base64, mimeType), onInputTranscript(text), onOutputTranscript(text),
  //   onInterrupted(), onTurnComplete(), onToolCall(calls), onToolCallCancellation(ids),
  //   onResumeHandle(handle), onGoAway(info), onClose({ code, reason })
  constructor(options, handlers = {}) {
    this.options = options;
    this.handlers = handlers;
    this.ws = null;
    this.ready = false;
  }

  // Resolves once the server has accepted the setup message.
  connect() {
    return new Promise((resolve, reject) => {
      const { apiKey, endpoint } = this.options;
      const ws = new WebSocket(`${endpoint || DEFAULT_ENDPOINT}?key=${encodeURIComponent(apiKey)}`);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;
      const decoder = new TextDecoder();
      let settled = false;

      const fail = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          ws.close();
        } catch { /* already closed */ }
        reject(error);
      };
      const timer = setTimeout(
        () => fail(new Error('Gemini did not accept the session in time. Check the model name and your network.')),
        SETUP_TIMEOUT_MS
      );

      ws.onopen = () => ws.send(JSON.stringify({ setup: this.buildSetup() }));

      ws.onmessage = (event) => {
        let message;
        try {
          message = JSON.parse(typeof event.data === 'string' ? event.data : decoder.decode(event.data));
        } catch (error) {
          console.warn('[DeepView] unreadable message from Gemini', error);
          return;
        }
        if (message.setupComplete) {
          this.ready = true;
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve();
          }
          return;
        }
        this.dispatch(message);
      };

      ws.onclose = (event) => {
        const wasReady = this.ready;
        this.ready = false;
        if (!settled) fail(new Error(explainClose(event)));
        else if (wasReady) this.handlers.onClose?.({ code: event.code, reason: explainClose(event) });
      };
    });
  }

  buildSetup() {
    const o = this.options;
    return {
      model: `models/${o.model}`,
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: o.voice || 'Puck' } } },
        // Only present for models that take a level; see lib/models.js. The
        // raw protocol spells the level in capitals ("LOW").
        ...(o.thinkingLevel && { thinkingConfig: { thinkingLevel: o.thinkingLevel.toUpperCase() } }),
      },
      systemInstruction: { parts: [{ text: o.systemInstruction }] },
      tools: [{ functionDeclarations: o.tools }],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      // Without compression a session with video is capped at about two minutes.
      contextWindowCompression: { slidingWindow: {} },
      sessionResumption: o.resumeHandle ? { handle: o.resumeHandle } : {},
    };
  }

  dispatch(message) {
    const h = this.handlers;
    const content = message.serverContent;
    if (content) {
      if (content.interrupted) h.onInterrupted?.();
      if (content.inputTranscription?.text) h.onInputTranscript?.(content.inputTranscription.text);
      if (content.outputTranscription?.text) h.onOutputTranscript?.(content.outputTranscription.text);
      for (const part of content.modelTurn?.parts || []) {
        if (part.inlineData?.data) h.onAudio?.(part.inlineData.data, part.inlineData.mimeType || '');
      }
      if (content.turnComplete) h.onTurnComplete?.();
    }
    if (message.toolCall?.functionCalls?.length) h.onToolCall?.(message.toolCall.functionCalls);
    if (message.toolCallCancellation?.ids?.length) h.onToolCallCancellation?.(message.toolCallCancellation.ids);
    const update = message.sessionResumptionUpdate;
    if (update?.resumable && update.newHandle) h.onResumeHandle?.(update.newHandle);
    if (message.goAway) h.onGoAway?.(message.goAway);
  }

  send(payload) {
    if (this.ready && this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(payload));
  }

  sendAudio(base64, sampleRate = 16000) {
    this.send({ realtimeInput: { audio: { data: base64, mimeType: `audio/pcm;rate=${sampleRate}` } } });
  }

  // Tells the server the microphone went quiet on purpose (muted), so it does
  // not wait for the rest of an utterance.
  sendAudioStreamEnd() {
    this.send({ realtimeInput: { audioStreamEnd: true } });
  }

  sendVideoFrame(base64, mimeType = 'image/jpeg') {
    this.send({ realtimeInput: { video: { data: base64, mimeType } } });
  }

  sendText(text) {
    this.send({ realtimeInput: { text } });
  }

  sendToolResponses(functionResponses) {
    this.send({ toolResponse: { functionResponses } });
  }

  close() {
    this.ready = false;
    this.handlers = {};
    try {
      this.ws?.close();
    } catch { /* already closed */ }
    this.ws = null;
  }
}
