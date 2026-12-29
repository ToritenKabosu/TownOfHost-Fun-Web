// Firestoreの購読を1か所にまとめる。画面を切り替えても購読は切れないので、戻ったときに即表示できる
import {
  collection, onSnapshot, query, orderBy, limit
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "../shared/firebase.js";

export const store = {
  contacts: [], logs: [], admins: [], invites: [], versions: [], announcements: [],
  ready: {},
};

const listeners = new Set();
export function onStore(cb) { listeners.add(cb); return () => listeners.delete(cb); }
export function notify(key) { listeners.forEach(cb => cb(key)); }

const SEVERITY_RANK = { critical: 2, warning: 1, info: 0 };
let unsubs = [];

function watch(key, ref, map) {
  const unsub = onSnapshot(ref, (snap) => {
    store[key] = map(snap.docs.map(d => ({ _id: d.id, ...d.data() })), snap);
    store.ready[key] = true;
    notify(key);
  }, (err) => {
    console.error(key, err);
    store.ready[key] = "error";
    notify(key);
  });
  unsubs.push(unsub);
}

export function startStore() {
  if (unsubs.length) return;

  watch("contacts", collection(db, "contact"), rows => rows);

  watch("logs", query(collection(db, "logs"), orderBy("created_at", "desc"), limit(200)), (docs) => {
    // 長いログは複数のドキュメントに分割されている。文字数は合算して、一覧には1件目だけ出す
    const chars = {};
    docs.forEach(l => {
      const k = l.group || l._id;
      chars[k] = (chars[k] || 0) + (l.text ? l.text.length : 0);
    });
    return docs
      .filter(l => (Number(l.part) || 1) === 1)
      .map(l => ({ ...l, _chars: chars[l.group || l._id] || 0 }));
  });

  watch("admins", collection(db, "admins"), rows => rows);
  watch("invites", collection(db, "invites"), rows => rows);
  watch("versions", collection(db, "mod_versions"), rows => rows.map(r => r._id).sort().reverse());
  watch("announcements", collection(db, "announcements"), rows =>
    rows.map(r => ({ ...r, id: r._id })).sort((a, b) =>
      (SEVERITY_RANK[b.severity] || 0) - (SEVERITY_RANK[a.severity] || 0)
      || String(b.updated_at || "").localeCompare(String(a.updated_at || ""))));
}

export function stopStore() {
  unsubs.forEach(u => u());
  unsubs = [];
  for (const k of Object.keys(store)) {
    if (Array.isArray(store[k])) store[k] = [];
  }
  store.ready = {};
}
