// Chat history, kept on the device in IndexedDB. Each chat holds what the
// user said, what Gemini answered and the documents Gemini wrote in the
// panel. Page text, screenshots and anything typed into a web page are never
// stored here.

const DB_NAME = 'deepview';
const STORE = 'chats';
const MAX_CHATS = 40;
const MAX_TURNS = 400; // per chat; older turns are dropped
const MAX_DOCUMENTS = 100;
const MAX_TEXT = 20000; // per turn or document

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run(mode, work) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = work(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

const clip = (text, n) => (text.length > n ? text.slice(0, n - 1) + '…' : text);

export function newChat(model) {
  return {
    id: crypto.randomUUID(),
    title: '',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    model,
    resumeHandle: null,
    resumeAt: 0,
    turns: [],
    documents: [],
  };
}

// A resumption handle lets a new connection continue the same Gemini session.
// Google keeps handles valid for two hours after the session ended.
export function resumableHandle(chat, now = Date.now()) {
  return chat?.resumeHandle && now - chat.resumeAt < 110 * 60 * 1000 ? chat.resumeHandle : null;
}

export const history = {
  // Newest first, without the turns and documents themselves.
  async list() {
    const chats = (await run('readonly', (store) => store.getAll())) || [];
    return chats
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((chat) => ({
        id: chat.id,
        title: chat.title || (chat.documents?.length ? `Document: ${chat.documents[0].title || 'Untitled'}` : 'Untitled chat'),
        updatedAt: chat.updatedAt,
        model: chat.model,
        messages: chat.turns.length,
        documents: chat.documents.length,
      }));
  },

  get(id) {
    return run('readonly', (store) => store.get(id));
  },

  async save(chat) {
    chat.updatedAt = Date.now();
    chat.turns = chat.turns.slice(-MAX_TURNS).map((turn) => ({ ...turn, text: clip(turn.text, MAX_TEXT) }));
    chat.documents = chat.documents.slice(-MAX_DOCUMENTS).map((doc) => ({ ...doc, markdown: clip(doc.markdown, MAX_TEXT) }));
    await run('readwrite', (store) => store.put(chat));
    // Keep only the newest chats.
    const all = (await run('readonly', (store) => store.getAll())) || [];
    const stale = all.sort((a, b) => b.updatedAt - a.updatedAt).slice(MAX_CHATS);
    if (stale.length) await run('readwrite', (store) => stale.forEach((chat) => store.delete(chat.id)));
  },

  remove(id) {
    return run('readwrite', (store) => store.delete(id));
  },

  clear() {
    return run('readwrite', (store) => store.clear());
  },
};
