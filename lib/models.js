// What each Live model accepts in its setup message. The models disagree, and
// a field one of them requires is an error on another:
// https://ai.google.dev/gemini-api/docs/live-api/capabilities

const THINKING_LEVELS = ['low', 'medium', 'high'];

// 'required': the session will not start without a thinking level.
// 'none':     the session will not start with one.
// 'optional': sent only when the user picked a level.
export function thinkingSupport(model) {
  if (/extended-thinking/.test(model)) return 'required';
  if (model === 'gemini-3.8-live') return 'none';
  return 'optional';
}

export function thinkingLevelFor(model, chosen) {
  const support = thinkingSupport(model);
  if (support === 'none') return '';
  if (THINKING_LEVELS.includes(chosen)) return chosen;
  return support === 'required' ? 'low' : '';
}

// Thought summaries ("includeThoughts") are documented for Extended Thinking;
// they are only asked for there, since an unknown field fails the setup.
export function wantsThoughts(model) {
  return /extended-thinking/.test(model);
}

// The "behavior" each function declaration must carry, or undefined to leave
// the field out.
// - Gemini 3.8 Live runs tools asynchronously unless told BLOCKING: it keeps
//   talking instead of waiting for the result. A browser agent needs each
//   step's result before the next, so blocking is requested there.
// - Extended Thinking only supports asynchronous calls and requires every
//   declaration to say NON_BLOCKING.
// - Older models only call tools sequentially and do not take the field.
export function toolBehavior(model) {
  if (model === 'gemini-3.8-live') return 'BLOCKING';
  if (/extended-thinking/.test(model)) return 'NON_BLOCKING';
  return undefined;
}
