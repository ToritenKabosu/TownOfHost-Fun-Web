import { doc, getDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";

import { GITHUB_OWNER, GITHUB_REPO, LINKS } from "./config.js";
import { app, db, auth } from "./firebase.js";

export { app, db, auth };
export const storage = getStorage(app);

export const EVENT_LABELS = { report: "新規報告", log: "ログ添付" };

let anonymousSignIn = null;
// 連投制限は匿名アカウントのIDを使っている
export function ensureAnonymousAuth() {
  if (!anonymousSignIn) {
    anonymousSignIn = new Promise((resolve, reject) => {

      const stop = onAuthStateChanged(auth, async (user) => {
        stop();

        if (user) {
          try {
            await user.getIdToken();
            resolve(user);
            return;
          } catch {

          }
        }
        try {
          const cred = await signInAnonymously(auth);
          resolve(cred.user);
        } catch (err) {
          anonymousSignIn = null;
          reject(err);
        }
      });
    });
  }
  return anonymousSignIn;
}

export function rateLimitKey(friendCode, uid) {
  const fc = (friendCode || "").trim().toLowerCase();
  return fc ? "fc_" + fc : "uid_" + uid;
}

const TEXT_DEFS = [
  { group: "見出し", key: "releases_heading", label: "リリース一覧の見出し", def: "リリース", en: "Releases" },
  { group: "見出し", key: "releases_sub", label: "リリース一覧の説明", def: "最新リリース", en: "Latest releases" },
  { group: "見出し", key: "report_heading", label: "報告欄の見出し", def: "お問い合わせフォーム", en: "Contact form" },

  { group: "報告フォーム", key: "report_notice", label: "フォーム上部の案内", def: "このフォームでの送信内容に対して、個別の返信は行っていません。", en: "We do not reply individually to messages sent through this form." },
  { group: "報告フォーム", key: "ticket_label", label: "チケットへのリンク文字", def: "返信が必要な場合はDiscordサーバーからチケットを発行してください", en: "If you need a reply, open a ticket on our Discord server" },
  { group: "報告フォーム", key: "label_title", label: "「タイトル」のラベル", def: "タイトル", en: "Title" },
  { group: "報告フォーム", key: "placeholder_title", label: "タイトル欄の例文", def: "送信内容の簡単な説明", en: "A short summary of your message" },
  { group: "報告フォーム", key: "label_category", label: "「種類」のラベル", def: "種類", en: "Type" },
  { group: "報告フォーム", key: "label_version", label: "「バージョン」のラベル", def: "バージョン", en: "Version" },
  { group: "報告フォーム", key: "label_detail", label: "「詳細」のラベル", def: "詳細", en: "Details" },
  { group: "報告フォーム", key: "placeholder_detail", label: "詳細欄の例文", def: "いつ・どこで・何をしたら起きたか", en: "When, where, and what you did when it happened" },
  { group: "報告フォーム", key: "attach_note", label: "添付のお願い", def: "ゲーム内の不具合報告の場合はログファイルの添付をお願いします。画像の添付は任意ですがお持ちの場合は送信していただけると助かります。", en: "For in-game bugs, please attach the log file. Images are optional, but they help a lot if you have any." },
  { group: "報告フォーム", key: "label_log", label: "「ログ」のラベル", def: "ゲームログ（任意）", en: "Game log (optional)" },
  { group: "報告フォーム", key: "upload_hint", label: "ファイル選択欄の文", def: "ログファイル（.txt / .log）をドラッグ＆ドロップ、またはクリックして選択", en: "Drop log files (.txt / .log) here, or click to choose" },
  { group: "報告フォーム", key: "label_image", label: "「画像」のラベル", def: "画像（任意）", en: "Images (optional)" },
  { group: "報告フォーム", key: "image_hint", label: "画像選択欄の文", def: "スクリーンショットをドラッグ＆ドロップ、またはクリックして選択（最大4枚）", en: "Drop screenshots here, or click to choose (up to 4)" },
  { group: "報告フォーム", key: "paste_hint", label: "貼り付け欄の例文", def: "ログを直接貼り付けることもできます", en: "You can also paste the log directly" },
  { group: "報告フォーム", key: "rate_note", label: "連投についての案内", def: "30分間につき2 件まで送信できます", en: "You can send up to 2 messages every 30 minutes" },
  { group: "報告フォーム", key: "log_note", label: "ログ欄の注意書き", def: "ログファイルは１回の送信につき３MBまで、ファイル数の制限はなし", en: "Up to 3MB of log files per submission. No limit on the number of files." },
  { group: "報告フォーム", key: "submit_label", label: "送信ボタンの文字", def: "送信する", en: "Send" },

  { group: "絞り込み", key: "version_unknown", label: "バージョン不明の選択肢", def: "一覧にない / 不明", en: "Not listed / unknown" },
  { group: "絞り込み", key: "version_not_needed", label: "バージョン不要のときの表示", def: "この種類では不要です", en: "Not needed for this type" },

  { group: "メッセージ", key: "msg_sent", label: "報告の送信成功", def: "送信が完了しました。ご協力ありがとうございます！", en: "Sent. Thank you for your help!" },
  { group: "完了画面", key: "done_heading", label: "見出し", def: "送信しました", en: "Sent" },
  { group: "完了画面", key: "done_body", label: "本文", def: "ご協力ありがとうございます。送信していただいた内容は開発者が確認します。", en: "Thank you. The developer will look through what you sent." },
  { group: "完了画面", key: "done_again", label: "ボタン", def: "続けて報告する", en: "Send another" },
  { group: "メッセージ", key: "msg_log_sent", label: "ログ送信の成功", def: "ログを送信しました。ご報告ありがとうございます！", en: "Log sent. Thank you for reporting!" },
  { group: "メッセージ", key: "msg_failed", label: "送信の失敗", def: "送信に失敗しました。時間をおいて再度お試しください。", en: "Could not send. Please wait a moment and try again." },
  { group: "メッセージ", key: "msg_need_title", label: "タイトル未入力", def: "タイトルを入力してください", en: "Please enter a title" },
  { group: "メッセージ", key: "msg_log_attached", label: "ゲームからのログ添付済み", def: "ゲームから送られたログが添付済みです", en: "The log sent from the game is already attached" },
  { group: "メッセージ", key: "msg_too_often", label: "連投を止めるとき", def: "30分間に送信できるのは2件までです。しばらく空けてからお試しください。", en: "You can send up to 2 messages every 30 minutes. Please try again later." },
  { group: "メッセージ", key: "msg_log_too_big", label: "ログが大きすぎる場合", def: "ログが大きいので、送る試合を選んでください。", en: "The log is large. Please choose which match to send." },
  { group: "メッセージ", key: "msg_log_no_split", label: "試合の区切りが無い場合", def: "ログが大きく、試合の区切りも見つかりませんでした。必要な部分だけを貼り付けてください。", en: "The log is large and no match markers were found. Please paste only the part you need." },
  { group: "メッセージ", key: "msg_log_segment_big", label: "選んだ試合も大きい場合", def: "選んだ試合のログも大きすぎます。もっと短い範囲を貼り付けてください。", en: "That match is still too large. Please paste a shorter part." },
  { group: "メッセージ", key: "msg_image_bad_type", label: "画像以外を選んだとき", def: "画像ファイルだけ添付できます", en: "Only image files can be attached" },
  { group: "メッセージ", key: "msg_image_big", label: "画像が大きすぎる場合", def: "画像は1枚8MBまでです", en: "Each image must be 8MB or smaller" },
  { group: "メッセージ", key: "msg_image_many", label: "画像の枚数が多い場合", def: "画像は4枚まで添付できます", en: "You can attach up to 4 images" },
  { group: "メッセージ", key: "msg_log_bad_type", label: "対応していないファイル", def: "テキスト形式のログ（.txt / .log）だけ送れます", en: "Only text logs (.txt / .log) can be sent" },
  { group: "メッセージ", key: "msg_from_game", label: "ゲームから来たとき", def: "ゲームから移動しました。内容を入力して送信してください", en: "You came from the game. Fill in the details and send." },
  { group: "メッセージ", key: "msg_log_from_game", label: "ゲームからログ付きで来たとき", def: "ゲームログを添付しました。内容を入力して送信してください", en: "The game log is attached. Fill in the details and send." },

  { group: "その他", key: "nav_report", label: "ヘッダー: 報告ボタン", def: "不具合を報告する", en: "Report a bug" },
  { group: "その他", key: "nav_admin", label: "ヘッダー: 管理者ボタン", def: "管理者ページ", en: "Admin" },
  { group: "その他", key: "footer", label: "フッター", def: "TownOfHost-Fun", en: "TownOfHost-Fun" },
];

const DEFAULT_TEXTS = Object.fromEntries(TEXT_DEFS.map(d => [d.key, d.def]));

export const DEFAULT_SITE = {
  site_name: "TownOfHost-Fun",
  badge: "Support Site",
  banner: "",
  links: {
    github: LINKS.github,
    wiki: LINKS.wiki,
    twitter: LINKS.twitter,
  },

  ticket_url: "",
  github_owner: GITHUB_OWNER,
  github_repo: GITHUB_REPO,

  categories: [
    { key: "ingame", label: "不具合（ゲーム内）", label_en: "Bug (in game)", version: true, hint: "いつ・どこで・何をしたら起きたか", hint_en: "When, where and what you did when it happened" },
    { key: "other", label: "不具合（その他）", label_en: "Bug (other)", version: false, hint: "いつ・どこで・何をしたら起きたか", hint_en: "When, where and what you did when it happened" },
    { key: "question", label: "質問・相談", label_en: "Question", version: false, hint: "内容をこちらに記載してください", hint_en: "Write your question here" },
    { key: "suggestion", label: "意見・提案", label_en: "Feedback", version: false, hint: "内容をこちらに記載してください", hint_en: "Write your idea here" },
  ],

  report_statuses: [
    { key: "new", label: "未対応", label_en: "New", color: "#f0b429" },
    { key: "doing", label: "確認中", label_en: "Looking into it", color: "#5b8cff" },
    { key: "done", label: "対応済み", label_en: "Fixed", color: "#3ecf8e" },
    { key: "wontfix", label: "対応不要", label_en: "Won't fix", color: "#9aa1ae" },
  ],
};

let siteConfig = DEFAULT_SITE;
const siteListeners = [];

function mergeSite(data) {
  if (!data) return { ...DEFAULT_SITE };
  const merged = { ...DEFAULT_SITE, ...data };

// 保存側にキーが無いとundefinedで上書きされてヘッダーのリンクごと消えるので、既定値で埋める
  merged.links = { ...DEFAULT_SITE.links };
  Object.entries(data.links || {}).forEach(([key, value]) => {
    if (value) merged.links[key] = value;
  });
  if (!Array.isArray(data.categories) || data.categories.length === 0) merged.categories = DEFAULT_SITE.categories;

  merged.categories = merged.categories.map(c => {
    const base = DEFAULT_SITE.categories.find(d => d.key === c.key);
    return {
      ...c,
      version: c.version === undefined ? (base ? base.version : false) : c.version,
      hint: c.hint === undefined ? (base ? base.hint : "") : c.hint,
    };
  });
  if (!Array.isArray(data.report_statuses) || data.report_statuses.length === 0) merged.report_statuses = DEFAULT_SITE.report_statuses;
  return merged;
}

try {
  const cached = localStorage.getItem("site-cache");
  if (cached) siteConfig = mergeSite(JSON.parse(cached));
} catch { }

onSnapshot(doc(db, "config", "site"), (snap) => {
  const data = snap.exists() ? snap.data() : null;
  siteConfig = mergeSite(data);
  try { localStorage.setItem("site-cache", JSON.stringify(data || {})); } catch { }
  siteListeners.forEach(cb => cb(siteConfig));
}, (err) => {
  console.error(err);
});

export function getSite() {
  return siteConfig;
}

export function onSite(cb) {
  siteListeners.push(cb);
  cb(siteConfig);
}

export function t(key) {
  const def = TEXT_DEFS.find(d => d.key === key);
  if (!def) return "";
  if (window.SITE_LANG === "en" && def.en) return def.en;
  return def.def || "";
}

// 英語表示のときは _en を使う。空ならそのまま日本語に落ちる
function localized(item, field) {
  if (!item) return "";
  if (window.SITE_LANG === "en" && item[field + "_en"]) return item[field + "_en"];
  return item[field] || "";
}

export function reportStatusOf(key) {
  const found = siteConfig.report_statuses.find(s => s.key === key);
  if (!found) return { key, label: key || "未設定", color: "#9aa1ae" };
  return { ...found, label: localized(found, "label") };
}

export function categoryNeedsVersion(key) {
  const c = siteConfig.categories.find(x => x.key === key);
  return c ? c.version !== false : false;
}

export function categoryHint(key) {
  return localized(siteConfig.categories.find(x => x.key === key), "hint");
}

export function categoryLabel(key) {
  const c = siteConfig.categories.find(x => x.key === key);
  return c ? localized(c, "label") : (key || "未分類");
}

export function applySiteChrome() {
  const site = siteConfig;
  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el && text) el.textContent = text;
  };

  const setHref = (id, url) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (url) el.href = url;
    else el.style.display = "none";
  };
  setText("site-name", site.site_name);
  setText("site-badge", site.badge);
  setHref("link-github", site.links.github);
  setHref("link-wiki", site.links.wiki);
  setHref("link-twitter", site.links.twitter);
  document.title = document.body.dataset.pageTitle
    ? `${document.body.dataset.pageTitle} | ${site.site_name}`
    : `${site.site_name} ${site.badge}`;
}

// Modが試合開始時にログに出してる "============== 3試合目 ==============" のやつ
const MATCH_MARK = /^.*?={5,}\s*(\d+)\s*試合目\s*={5,}.*$/gm;

export function splitLogByMatch(text) {
  const re = new RegExp(MATCH_MARK.source, "gm");
  const marks = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    const time = m[0].match(/\[(\d{2}:\d{2}:\d{2})/);
    marks.push({ index: m.index, number: m[1], time: time ? time[1] : "" });
    if (re.lastIndex === m.index) re.lastIndex++;
  }
  if (marks.length === 0) return [];

  const segments = marks.map((mk, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].index : text.length;
    return {
      label: `${mk.number}試合目` + (mk.time ? `（${mk.time}〜）` : ""),
      text: text.slice(mk.index, end),
    };
  });

  if (marks[0].index > 0) {
    segments.unshift({
      label: "試合開始前（起動直後のログ）",
      text: text.slice(0, marks[0].index),
    });
  }
  return segments;
}

export function setupTheme() {
  document.documentElement.dataset.theme = "light";
  const btn = document.getElementById("theme-toggle");
  if (btn) btn.remove();
  try { localStorage.removeItem("theme"); } catch { }
}

export function toast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.style.display = "block";
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.style.display = "none"; }, 3500);
}

export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function escapeAttr(s) {
  return String(s ?? "").replace(/"/g, "&quot;");
}

let webhookEndpoints = [];
const webhookListeners = [];

onSnapshot(doc(db, "config", "webhooks"), (snap) => {
  const data = snap.exists() ? snap.data() : null;
  webhookEndpoints = (data && Array.isArray(data.endpoints)) ? data.endpoints : [];
  webhookListeners.forEach(cb => cb(webhookEndpoints));
}, (err) => {
  console.error(err);
});

export function getWebhookEndpoints() {
  return webhookEndpoints;
}

export function setWebhookEndpoints(list) {
  webhookEndpoints = list;
}

export function onWebhookConfig(cb) {
  webhookListeners.push(cb);
  cb(webhookEndpoints);
}

export function webhookBody(endpoint, event, payload) {
  if (endpoint.type === "json") {
    return JSON.stringify({ event, ...payload });
  }

  const fields = [];
  if (payload.receipt) fields.push({ name: "受付番号", value: payload.receipt, inline: true });
  if (payload.category) fields.push({ name: "種類", value: categoryLabel(payload.category), inline: true });
  if (payload.version) fields.push({ name: "バージョン", value: "v" + payload.version, inline: true });
  if (payload.status) fields.push({ name: "状態", value: reportStatusOf(payload.status).label, inline: true });
  if (payload.friendcode) fields.push({ name: "フレンドコード", value: payload.friendcode, inline: true });
  if (payload.log_url) fields.push({ name: "ログ", value: payload.log_url });
  if (payload.has_log) fields.push({ name: "ログ", value: "添付あり（管理者ページで確認）", inline: true });
  if (payload.has_image) fields.push({ name: "画像", value: `${payload.has_image}枚（このメッセージに添付）`, inline: true });

  return JSON.stringify({
    username: siteConfig.site_name,
    embeds: [{
      title: payload.heading || event,
      description: (payload.title || "") + (payload.content ? "\n\n" + payload.content.slice(0, 1500) : ""),
      color: payload.color || 5992447,
      fields,
      timestamp: new Date().toISOString(),
    }],
  });
}

function matchesCategory(endpoint, payload) {
  const cats = Array.isArray(endpoint.categories) ? endpoint.categories : [];
  if (cats.length === 0) return true;
  if (!payload || !payload.category) return true;
  return cats.includes(payload.category);
}

// 画像はDiscordのWebhookに直接送っちゃう
function webhookRequest(endpoint, event, payload, files) {
  const body = webhookBody(endpoint, event, payload);
  if (endpoint.type === "json" || !files || files.length === 0) {
    return { headers: { "Content-Type": "application/json" }, body };
  }

  const form = new FormData();
  form.append("payload_json", body);
  files.forEach((file, i) => form.append(`files[${i}]`, file, file.name));

  return { headers: undefined, body: form };
}

export async function fireWebhooks(event, payload, files = []) {
  const targets = webhookEndpoints.filter(e =>
    e && e.enabled !== false
    && Array.isArray(e.events) && e.events.includes(event)
    && matchesCategory(e, payload));
  await Promise.all(targets.map(async (endpoint) => {
    try {
      const { headers, body } = webhookRequest(endpoint, event, payload, files);
      await fetch(endpoint.url, { method: "POST", headers, body });
    } catch (err) {

      console.error("webhook送信に失敗しました", endpoint.url, err);
    }
  }));
}

export async function isAdminUser(uid) {
  if (!uid) return false;
  try {
    const snap = await getDoc(doc(db, "admins", uid));
    return snap.exists();
  } catch {
    return false;
  }
}
