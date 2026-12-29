import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db } from "../firebase.js";
import { store, onStore, notify, startStore, stopStore } from "./store.js";
import { $, $$, esc, toast, skeleton } from "./ui.js";

const html = document.documentElement;
const view = $("#view");
const shell = $("#shell");

// 画面ごとのファイルは、開いたときに初めて読み込む
const ROUTES = {
  reports: { title: "報告", load: () => import("./views/reports.js") },
  logs: { title: "ログ", load: () => import("./views/logs.js") },
  announcements: { title: "お知らせ", load: () => import("./views/announcements.js") },
  statuses: { title: "ステータス・カテゴリ", load: () => import("./views/statuses.js") },
  versions: { title: "バージョン", load: () => import("./views/versions.js") },
  webhooks: { title: "Webhook", load: () => import("./views/webhooks.js") },
  team: { title: "管理者・招待", load: () => import("./views/team.js") },
};

const setHint = (on) => { try { on ? localStorage.setItem("tohf-admin", "1") : localStorage.removeItem("tohf-admin"); } catch { } };
const toLogin = () => { setHint(false); location.replace("/login"); };

/* ---------- ルーティング（ページを再読み込みせずに画面だけ差し替える） ---------- */
let current = null;
let navToken = 0;

async function route() {
  const name = (location.hash.match(/^#\/([a-z]+)/) || [])[1];
  if (!ROUTES[name]) { location.replace("#/reports"); return; }

  const token = ++navToken;
  shell.classList.remove("nav-open");
  $$("#side-nav a").forEach(a => {
    if (a.dataset.route === name) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  $("#page-title").textContent = ROUTES[name].title;
  document.title = `${ROUTES[name].title} | 管理画面 | TownOfHost-Fun`;

  if (current && current.unmount) current.unmount();
  current = null;
  view.innerHTML = skeleton(3);
  window.scrollTo(0, 0);

  try {
    const mod = await ROUTES[name].load();
    if (token !== navToken) return;
    current = mod.default;
    // 画面ごとに新しい入れ物を作る。前の画面のイベントも一緒に消える
    const box = document.createElement("div");
    view.replaceChildren(box);
    current.mount(box);
  } catch (err) {
    console.error(err);
    if (token === navToken) view.innerHTML = `<div class="empty">画面の読み込みに失敗しました。再読み込みしてください。</div>`;
  }
}

window.addEventListener("hashchange", route);

onStore((key) => {
  if (key === "contacts") updateCount();
  if (current && current.keys && current.keys.includes(key) && current.render) current.render(key);
});

function updateCount() {
  const el = $("#count-reports");
  if (!el) return;
  const n = store.contacts.filter(c => (c.status || "new") === "new").length;
  el.textContent = n > 99 ? "99+" : n ? String(n) : "";
}

/* ---------- サイドバー（スマホ） ---------- */
$("#menu-btn").addEventListener("click", () => shell.classList.toggle("nav-open"));
$("#scrim").addEventListener("click", () => shell.classList.remove("nav-open"));
$("#logout-btn").addEventListener("click", async () => {
  try { await signOut(auth); } catch (err) { console.error(err); }
  toLogin();
});

/* ---------- ログインの確認 ---------- */
let entered = false;

function setUser(name) {
  $("#user-name").textContent = name;
  $("#user-avatar").textContent = (name || "?").trim().charAt(0) || "?";
}

async function enter(user) {
  if (entered) return;
  entered = true;
  setUser(user.displayName || user.email || "管理者");
  startStore();
  html.classList.add("authed");

  // 共通設定（ステータス・カテゴリ・Webhook）は common.js から取る。画面の表示を止めないよう後から読む
  import("../common.js").then(({ onSite, onWebhookConfig }) => {
    onSite(() => notify("site"));
    onWebhookConfig(() => notify("webhooks"));
  });

  route();
}

function reject() {
  entered = false;
  stopStore();
  toLogin();
}

onAuthStateChanged(auth, async (user) => {
  if (!user || user.isAnonymous) { reject(); return; }

  // 前回ログインできていた端末なら、確認の完了を待たずに先に画面を出す
  if (html.classList.contains("hinted")) enter(user);

  try {
    const snap = await getDoc(doc(db, "admins", user.uid));
    if (!snap.exists()) { reject(); return; }
    setHint(true);
    const p = snap.data() || {};
    setUser(p.github_login || p.label || user.displayName || user.email || "管理者");
    await enter(user);
  } catch (err) {
    console.error(err);
    // 通信エラーのときは追い出さず、そのまま使えるようにしておく
    if (!entered) toast("権限の確認に失敗しました。接続を確認してください");
  }
});
