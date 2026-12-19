// What each Live model accepts in its setup message. The models disagree, and
// a field one of them requires is an error on another:
// https://ai.google.dev/gemini-api/docs/live-api/capabilities
//
// Only fields a model is known to accept are sent; an unknown field fails the
// whole setup, so a new model gets the smallest setup until it is checked.

// Every thinking level a model can take, in the order the Settings menu shows
// them. An empty list means the model takes no thinking level at all.
const THINKING = {
  'gemini-live-1': ['minimal', 'low', 'medium', 'high'],
  'gemini-4-live': ['minimal', 'low', 'medium', 'high'],
  'gemini-3.8-live': [],
  'gemini-3.8-live-extended-thinking': ['low', 'medium', 'high'], // no "minimal"
  'gemini-3.1-flash-live-preview': ['minimal', 'low', 'medium', 'high'],
  'gemini-2.5-flash-native-audio-preview-12-2025': [],
};

// Models whose setup must carry a thinking level.
const THINKING_REQUIRED = new Set(['gemini-3.8-live-extended-thinking']);

// The "behavior" each function declaration must carry, or undefined to leave
// the field out.
// - Gemini 3.8 Live runs tools asynchronously unless told BLOCKING: it keeps
//   talking instead of waiting for the result. A browser agent needs each
//   step's result before the next, so blocking is requested there.
// - Extended Thinking only supports asynchronous calls and requires every
//   declaration to say NON_BLOCKING.
// - Gemini Live 1 and Gemini 4 Live take asynchronous tools; whether they also
//   accept BLOCKING is not documented, so they get the model's default.
// - Older models only call tools sequentially and do not take the field.
const BEHAVIOR = {
  'gemini-3.8-live': 'BLOCKING',
  'gemini-3.8-live-extended-thinking': 'NON_BLOCKING',
};

// The levels a model accepts. Unknown models are assumed to take the common
// low/medium/high set, as earlier models do.
export function thinkingLevels(model) {
  return THINKING[model] || ['low', 'medium', 'high'];
}

// 'required': the session will not start without a thinking level.
// 'none':     the session will not start with one.
// 'optional': sent only when the user picked a level.
export function thinkingSupport(model) {
  if (THINKING_REQUIRED.has(model)) return 'required';
  return thinkingLevels(model).length ? 'optional' : 'none';
}

export function thinkingLevelFor(model, chosen) {
  const levels = thinkingLevels(model);
  if (levels.includes(chosen)) return chosen;
  return thinkingSupport(model) === 'required' ? levels[0] : '';
}

// Thought summaries ("includeThoughts") are documented for Extended Thinking;
// they are only asked for there, since an unknown field fails the setup.
export function wantsThoughts(model) {
  return THINKING_REQUIRED.has(model);
}

export function toolBehavior(model) {
  return BEHAVIOR[model];
}

// Models in the Settings menu, newest first. The two legacy ones are kept for
// keys that cannot use the current models.
export const BUILT_IN_MODELS = [
  { id: 'gemini-live-1', label: 'Gemini Live 1 (newest)' },
  { id: 'gemini-4-live', label: 'Gemini 4 Live' },
  { id: 'gemini-3.8-live', label: 'Gemini 3.8 Live' },
  { id: 'gemini-3.8-live-extended-thinking', label: 'Gemini 3.8 Live Extended Thinking' },
  { id: 'gemini-3.1-flash-live-preview', label: 'Gemini 3.1 Flash Live (legacy)' },
  { id: 'gemini-2.5-flash-native-audio-preview-12-2025', label: 'Gemini 2.5 Flash Native Audio (legacy)' },
];

// Models that speak but are not conversational assistants (live translation
// and transcription). They are left out when the model list is refreshed.
const NOT_AN_ASSISTANT = /translate|transcribe/i;

// Picks the conversational Live models out of a ListModels response, so a
// model released after this extension was built still shows up in Settings.
export function liveModelsFrom(list = []) {
  const ids = [];
  for (const model of list) {
    const id = String(model.name || '').replace(/^models\//, '');
    const methods = model.supportedGenerationMethods || [];
    if (!id || NOT_AN_ASSISTANT.test(id)) continue;
    if (!methods.includes('bidiGenerateContent')) continue;
    ids.push(id);
  }
  return [...new Set(ids)].sort();
}
