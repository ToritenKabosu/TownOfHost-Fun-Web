import {
  collection, doc, onSnapshot, updateDoc, setDoc, addDoc, deleteDoc, getDoc, getDocs, query, where, orderBy, limit
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {
  signInWithEmailAndPassword, signOut, onAuthStateChanged, GithubAuthProvider, signInWithPopup, deleteUser, getAdditionalUserInfo
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {
  db, auth, EVENT_LABELS,
  getSite, onSite, reportStatusOf, categoryLabel, applySiteChrome, setupTheme,
  toast, escapeHtml, escapeAttr,
  fireWebhooks, webhookBody, getWebhookEndpoints, setWebhookEndpoints, onWebhookConfig
} from "./common.js";

function setupTabs() {
  document.querySelectorAll("[data-tabs]").forEach(group => {

    let scope = group.parentElement;
    while (scope && !scope.querySelector(":scope > [data-panel]")) scope = scope.parentElement;
    if (!scope) return;
    group.querySelectorAll("[data-tab]").forEach(btn => {
      btn.addEventListener("click", () => {
        const name = btn.dataset.tab;
        group.querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("active", b === btn));
        scope.querySelectorAll(":scope > [data-panel]").forEach(panel => {
          panel.classList.toggle("active", panel.dataset.panel === name);
        });
        if (group.dataset.tabs === "main") {

          try { localStorage.setItem("admin-tab", name); } catch { }
        }
      });
    });
  });

  try {
    const saved = localStorage.getItem("admin-tab");
    if (saved) {
      const btn = document.querySelector(`[data-tabs="main"] [data-tab="${saved}"]`);
      if (btn) btn.click();
    }
  } catch { }
}
setupTabs();
setupTheme();

const loginBox = document.getElementById("login-box");
const adminPanel = document.getElementById("admin-panel");
const loginError = document.getElementById("login-error");
const loginHint = document.getElementById("login-hint");
let isAdminUser = false;

// ページがlogin.htmlかadmin.htmlかを判定
const isLoginPage = window.location.pathname === "/login.html" || window.location.pathname === "/login" || window.location.pathname.endsWith("/login") || window.location.pathname.endsWith("/login.html");
const isAdminPage = window.location.pathname === "/admin.html" || window.location.pathname === "/admin" || window.location.pathname.endsWith("/admin") || window.location.pathname.endsWith("/admin.html");

// デバッグ用ログ
console.log("Page path:", window.location.pathname);
console.log("isLoginPage:", isLoginPage);
console.log("isAdminPage:", isAdminPage);
console.log("loginBox exists:", !!loginBox);
console.log("adminPanel exists:", !!adminPanel);

function authErrorMessage(err) {
  switch (err && err.code) {
    case "auth/invalid-email": return "メールアドレスの形式が正しくありません。";
    case "auth/missing-password": return "パスワードを入力してください。";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found": return "メールアドレスまたはパスワードが違います。";
    case "auth/user-disabled": return "このアカウントは無効化されています。";
    case "auth/too-many-requests": return "試行回数が多すぎます。しばらく待ってからお試しください。";
    case "auth/network-request-failed": return "ネットワークエラーです。接続を確認してください。";
    case "auth/operation-not-allowed":
      return "このログイン方法がFirebaseで有効になっていません。コンソールの Authentication > Sign-in method で有効にしてください。";
    case "auth/popup-blocked":
      return "ポップアップがブロックされました。ブラウザの設定で許可してください。";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "ログインを中止しました。";
    case "auth/account-exists-with-different-credential":
      return "同じメールアドレスの別のログイン方法が既に登録されています。";
    case "auth/unauthorized-domain":
      return "このドメインからのログインが許可されていません（Authentication > Settings > 承認済みドメイン）。";
    default: return `ログインに失敗しました（${(err && err.code) || err}）`;
  }
}

async function doLogin() {
  pendingInvite = readInviteCode();
  const email = document.getElementById("admin-email").value.trim();
  const password = document.getElementById("admin-password").value;
  loginError.textContent = "";
  loginHint.innerHTML = "";

  if (!email || !password) {
    loginError.textContent = "メールアドレスとパスワードを入力してください。";
    return;
  }

  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    console.error(err);
    loginError.textContent = authErrorMessage(err);
  }
}

function readInviteCode() {
  const el = document.getElementById("invite-code");
  return el ? el.value.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "") : "";
}
let pendingInvite = "";

let lastGithubLogin = "";

async function doGithubLogin() {
  pendingInvite = readInviteCode();
  loginError.textContent = "";
  loginHint.innerHTML = "";
  try {
    const result = await signInWithPopup(auth, new GithubAuthProvider());
    const info = getAdditionalUserInfo(result);
    lastGithubLogin = (info && info.username) || "";
  } catch (err) {
    console.error(err);
    loginError.textContent = authErrorMessage(err);
  }
}

document.getElementById("github-login-btn")?.addEventListener("click", doGithubLogin);
document.getElementById("admin-login-btn")?.addEventListener("click", doLogin);
document.getElementById("admin-password")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") doLogin();
});
document.getElementById("admin-logout-btn")?.addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async (user) => {
  console.log("[Auth] callback called, user uid:", user?.uid);

  if (!user || user.isAnonymous) {
    isAdminUser = false;
    unsubscribeAll();
    // ログアウト状態
    if (isLoginPage) {
      // ログインページ：ログインボックスを表示
      if (loginBox) loginBox.classList.remove("hidden");
      if (adminPanel) adminPanel.classList.remove("visible");
    } else if (isAdminPage) {
      // 管理ページ：ログインページにリダイレクト
      window.location.href = "/login.html";
    }
    return;
  }

  try {
    const adminDoc = await getDoc(doc(db, "admins", user.uid));
    if (adminDoc.exists()) {
      isAdminUser = true;
      // ログイン状態
      if (isLoginPage) {
        // ログインページ：管理ページにリダイレクト
        window.location.href = "/admin.html";
        return; // リダイレクト後の処理を実行しない
      }
      if (isAdminPage) {
        // 管理ページのみ：UIを更新
        // admin.htmlには loginError, loginHint, loginBox は存在しないので操作不可
        console.log("[Auth] admin.htmlでUIを更新開始");
        if (adminPanel) {
          adminPanel.classList.add("visible");
          console.log("[Auth] adminPanel.visible added, classList:", adminPanel.classList.value);
        }

        const profile = adminDoc.data() || {};
        const shownName = lastGithubLogin || profile.github_login || user.displayName || user.email || user.uid;
        const adminUserInfo = document.getElementById("admin-user-info");
        if (adminUserInfo) {
          adminUserInfo.textContent = `ログイン中: ${shownName}`;
          console.log("[Auth] ユーザー情報更新:", shownName);
        }

        if (lastGithubLogin && profile.github_login !== lastGithubLogin) {
          updateDoc(doc(db, "admins", user.uid), { github_login: lastGithubLogin })
            .catch(err => console.error(err));
        }
        console.log("[Auth] subscribeベース関数を実行");
        subscribeContacts();
        subscribeLogs();
        subscribeAdmins();
        subscribeInvites();
        console.log("[Auth] renderAll()を実行");
        renderAll();
        console.log("[Auth] UI更新完了");
      }
    } else if (pendingInvite) {

      try {
        await setDoc(doc(db, "admins", user.uid), {
          invite: pendingInvite,
          label: lastGithubLogin || user.displayName || user.email || "",
          github_login: lastGithubLogin || "",
          added_at: new Date().toISOString(),
        });
        await updateDoc(doc(db, "invites", pendingInvite), {
          used: true,
          used_by: user.uid,
          used_at: new Date().toISOString(),
        });
        pendingInvite = "";
        toast("管理者として登録しました");
        location.reload();
      } catch (err) {
        console.error(err);
        pendingInvite = "";
        loginError.textContent = "招待コードが正しくないか、すでに使われています。";
        await discardAccount(user);
      }
    } else {

      isAdminUser = false;
      loginError.textContent = "このアカウントには権限がありません。";
      loginHint.textContent = "";
      await discardAccount(user);
    }
  } catch (e) {
    console.error(e);
    loginError.textContent = `権限の確認に失敗しました（${e.code || e.message}）`;
    await signOut(auth);
  }
});

async function discardAccount(user) {
  isAdminUser = false;
  try {
    await deleteUser(user);
  } catch (err) {
    console.error(err);
    try { await signOut(auth); } catch { }
  }
}

function renderAll() {
  renderSiteForm();
  renderReportStatuses();
  renderCategories();
  renderVersions();
  renderAdminContacts();
  renderLogs();
  renderWebhooks();
  renderAdminUsers();
  renderInvites();
}

onSite(() => {
  applySiteChrome();
  if (isAdminUser) renderAll();
});

async function saveSite(patch) {
  const next = { ...getSite(), ...patch };
  try {
    await setDoc(doc(db, "config", "site"), next);
    toast("設定を保存しました");
  } catch (err) {
    console.error(err);
    toast("保存に失敗しました（管理者権限を確認してください）");
  }
}

function renderSiteForm() {
  if (!isAdminUser) return;
  const site = getSite();
  const set = (id, v) => { const el = document.getElementById(id); if (el && document.activeElement !== el) el.value = v ?? ""; };

  set("set-site-name", site.site_name);
  set("set-badge", site.badge);
  set("set-banner", site.banner);
  set("set-link-github", site.links.github);
  set("set-ticket-url", site.ticket_url);
  set("set-link-wiki", site.links.wiki);
  set("set-gh-owner", site.github_owner);
  set("set-gh-repo", site.github_repo);
}

document.getElementById("site-save").addEventListener("click", () => {
  const val = (id) => document.getElementById(id).value.trim();
  saveSite({
    site_name: val("set-site-name") || "TownOfHost-Fun",
    badge: val("set-badge"),
    banner: val("set-banner"),
    links: {
      github: val("set-link-github"),
      wiki: val("set-link-wiki"),
    },
    ticket_url: val("set-ticket-url"),
    github_owner: val("set-gh-owner"),
    github_repo: val("set-gh-repo"),
  });
});

const reportStatusList = document.getElementById("report-status-list");

function renderReportStatuses() {
  if (!isAdminUser || !reportStatusList) return;
  const list = getSite().report_statuses;

  reportStatusList.innerHTML = list.map((s, i) => `
    <div class="def-row" data-index="${i}">
      <input type="text" class="rs-label" value="${escapeAttr(s.label)}" placeholder="表示名">
      <input type="text" class="rs-label-en" value="${escapeAttr(s.label_en || "")}" placeholder="English">
      <input type="color" class="rs-color" value="${escapeAttr(s.color || "#9aa1ae")}">
      <span class="def-key">${escapeHtml(s.key)}</span>
      <span style="display:flex; gap:6px;">
        <button class="btn secondary rs-save">保存</button>
        <button class="btn secondary rs-del" ${list.length <= 1 ? "disabled" : ""}>削除</button>
      </span>
    </div>`).join("");

  reportStatusList.querySelectorAll(".rs-save").forEach(b => b.addEventListener("click", (e) => {
    const row = e.target.closest(".def-row");
    const i = Number(row.dataset.index);
    const next = getSite().report_statuses.map(x => ({ ...x }));
    next[i].label = row.querySelector(".rs-label").value.trim() || next[i].key;
    next[i].label_en = row.querySelector(".rs-label-en").value.trim();
    next[i].color = row.querySelector(".rs-color").value;
    saveSite({ report_statuses: next });
  }));

  reportStatusList.querySelectorAll(".rs-del").forEach(b => b.addEventListener("click", (e) => {
    const i = Number(e.target.closest(".def-row").dataset.index);
    const next = getSite().report_statuses.map(x => ({ ...x }));
    const removed = next.splice(i, 1)[0];
    const used = allContacts.filter(c => (c.status || "new") === removed.key).length;
    if (used > 0 && !confirm(`この区分の報告が ${used} 件あります。削除すると「${removed.key}」と表示されます。続けますか？`)) return;
    saveSite({ report_statuses: next });
  }));
}

document.getElementById("report-status-add").addEventListener("click", () => {
  const input = document.getElementById("report-status-new-label");
  const label = input.value.trim();
  if (!label) { toast("表示名を入力してください"); return; }
  const next = getSite().report_statuses.map(x => ({ ...x }));
  next.push({
    key: "r" + Date.now().toString(36),
    label,
    label_en: (document.getElementById("report-status-new-label-en")?.value || "").trim(),
    color: document.getElementById("report-status-new-color").value,
  });
  input.value = "";
  saveSite({ report_statuses: next });
});

const categoryList = document.getElementById("category-list");

function renderCategories() {
  if (!isAdminUser || !categoryList) return;
  const categories = getSite().categories;

  categoryList.innerHTML = categories.map((c, i) => `
    <div class="def-row" data-index="${i}">
      <input type="text" class="c-label" value="${escapeAttr(c.label)}" placeholder="表示名">
      <input type="text" class="c-label-en" value="${escapeAttr(c.label_en || "")}" placeholder="English">
      <input type="text" class="c-hint" value="${escapeAttr(c.hint || "")}" placeholder="詳細欄の記入例">
      <input type="text" class="c-hint-en" value="${escapeAttr(c.hint_en || "")}" placeholder="English">
      <label class="webhook-check"><input type="checkbox" class="c-version" ${c.version !== false ? "checked" : ""}> バージョンを選ばせる</label>
      <span class="def-key">${escapeHtml(c.key)}</span>
      <span style="display:flex; gap:6px;">
        <button class="btn secondary c-save">保存</button>
        <button class="btn secondary c-del" ${categories.length <= 1 ? "disabled" : ""}>削除</button>
      </span>
    </div>`).join("");

  categoryList.querySelectorAll(".c-save").forEach(b => b.addEventListener("click", (e) => {
    const row = e.target.closest(".def-row");
    const i = Number(row.dataset.index);
    const list = getSite().categories.map(x => ({ ...x }));
    list[i].label = row.querySelector(".c-label").value.trim() || list[i].key;
    list[i].label_en = row.querySelector(".c-label-en").value.trim();
    list[i].version = row.querySelector(".c-version").checked;
    list[i].hint = row.querySelector(".c-hint").value.trim();
    list[i].hint_en = row.querySelector(".c-hint-en").value.trim();
    saveSite({ categories: list });
  }));

  categoryList.querySelectorAll(".c-del").forEach(b => b.addEventListener("click", (e) => {
    const i = Number(e.target.closest(".def-row").dataset.index);
    const list = getSite().categories.map(x => ({ ...x }));
    list.splice(i, 1);
    saveSite({ categories: list });
  }));
}

document.getElementById("category-add").addEventListener("click", () => {
  const input = document.getElementById("category-new-label");
  const label = input.value.trim();
  if (!label) { toast("表示名を入力してください"); return; }
  const list = getSite().categories.map(x => ({ ...x }));
  const hintInput = document.getElementById("category-new-hint");
  list.push({
    key: "c" + Date.now().toString(36),
    label,
    label_en: (document.getElementById("category-new-label-en")?.value || "").trim(),
    version: document.getElementById("category-new-version").checked,
    hint: hintInput.value.trim(),
    hint_en: (document.getElementById("category-new-hint-en")?.value || "").trim(),
  });
  hintInput.value = "";
  input.value = "";
  saveSite({ categories: list });
});

const versionList = document.getElementById("version-list");
let knownVersions = [];

onSnapshot(collection(db, "mod_versions"), (snap) => {
  knownVersions = snap.docs.map(d => d.id).sort().reverse();
  renderVersions();
}, (err) => console.error(err));

function renderVersions() {
  if (!isAdminUser || !versionList) return;
  if (knownVersions.length === 0) {
    versionList.innerHTML = `<div class="empty-state">登録されているバージョンはありません</div>`;
    return;
  }
  versionList.innerHTML = knownVersions.map(v => `
    <span class="version-chip" data-v="${escapeAttr(v)}">v${escapeHtml(v)}<button class="v-del" title="削除">×</button></span>
  `).join("");

  versionList.querySelectorAll(".v-del").forEach(b => b.addEventListener("click", async (e) => {
    const v = e.target.closest(".version-chip").dataset.v;
    try {
      await deleteDoc(doc(db, "mod_versions", v));
      toast(`v${v} を削除しました`);
    } catch (err) {
      console.error(err);
      toast("削除に失敗しました");
    }
  }));
}

document.getElementById("version-add").addEventListener("click", async () => {
  const input = document.getElementById("version-new");
  const v = input.value.trim();
  if (!v) { toast("バージョンを入力してください"); return; }
  try {
    await setDoc(doc(db, "mod_versions", v), { added_at: new Date().toISOString() });
    input.value = "";
    toast(`v${v} を追加しました`);
  } catch (err) {
    console.error(err);
    toast("追加に失敗しました（管理者権限を確認してください）");
  }
});

function versionOptions(selected) {
  const opts = [`<option value="" ${!selected ? "selected" : ""}>未指定</option>`];
  for (const v of knownVersions) {
    opts.push(`<option value="${escapeAttr(v)}" ${selected === v ? "selected" : ""}>v${escapeHtml(v)}</option>`);
  }
  if (selected && !knownVersions.includes(selected)) {
    opts.push(`<option value="${escapeAttr(selected)}" selected>v${escapeHtml(selected)}</option>`);
  }
  return opts.join("");
}

const adminContactList = document.getElementById("admin-contact-list");
let allContacts = [];
let contactUnsub = null;

function subscribeContacts() {
  if (contactUnsub) return;
  contactUnsub = onSnapshot(collection(db, "contact"), (snap) => {
    allContacts = snap.docs.map(d => ({ _id: d.id, ...d.data() }));
    renderAdminContacts();
  }, (err) => {
    console.error(err);
    adminContactList.innerHTML = `<div class="empty-state">読み込みに失敗しました</div>`;
  });
}

function unsubscribeAll() {
  if (contactUnsub) { contactUnsub(); contactUnsub = null; }
  if (logUnsub) { logUnsub(); logUnsub = null; }
  if (adminUnsub) { adminUnsub(); adminUnsub = null; }
  if (inviteUnsub) { inviteUnsub(); inviteUnsub = null; }
  allContacts = [];
  allLogs = [];
  allAdmins = [];
  allInvites = [];
}

const contactFilterSelect = document.getElementById("contact-filter");
const contactSortSelect = document.getElementById("contact-sort");
const contactCatSelect = document.getElementById("contact-cat");
let contactFilter = "";
let contactCat = "";
let contactSort = "category";

if (contactFilterSelect) {
  contactFilterSelect.addEventListener("change", () => {
    contactFilter = contactFilterSelect.value;
    renderAdminContacts();
  });
}
if (contactSortSelect) {
  contactSortSelect.addEventListener("change", () => {
    contactSort = contactSortSelect.value;
    renderAdminContacts();
  });
}
if (contactCatSelect) {
  contactCatSelect.addEventListener("change", () => {
    contactCat = contactCatSelect.value;
    renderAdminContacts();
  });
}

function sortContacts(rows) {
  const byDateDesc = (a, b) => String(b.created_at || "").localeCompare(String(a.created_at || ""));
  const order = getSite().report_statuses.map(st => st.key);
  const catOrder = getSite().categories.map(c => c.key);
  switch (contactSort) {
    case "category":
      return rows.sort((a, b) => {
        const d = catOrder.indexOf(a.category || "") - catOrder.indexOf(b.category || "");
        return d !== 0 ? d : byDateDesc(a, b);
      });
    case "old":
      return rows.sort((a, b) => -byDateDesc(a, b));
    case "number":
      return rows.sort((a, b) => (Number(b.number) || 0) - (Number(a.number) || 0));
    case "status":
      return rows.sort((a, b) => {
        const d = order.indexOf(a.status || "new") - order.indexOf(b.status || "new");
        return d !== 0 ? d : byDateDesc(a, b);
      });
    default:
      return rows.sort(byDateDesc);
  }
}

function renderAdminContacts() {
  if (!isAdminUser) return;

  if (contactFilterSelect) {
    contactFilterSelect.innerHTML = `<option value="">すべて</option>` +
      getSite().report_statuses.map(st =>
        `<option value="${escapeAttr(st.key)}">${escapeHtml(st.label)}</option>`).join("");
    contactFilterSelect.value = contactFilter;
  }
  if (contactCatSelect) {
    contactCatSelect.innerHTML = `<option value="">すべての種類</option>` +
      getSite().categories.map(c =>
        `<option value="${escapeAttr(c.key)}">${escapeHtml(c.label)}</option>`).join("");
    contactCatSelect.value = contactCat;
  }

  const rows = sortContacts(
    allContacts
      .filter(c => !contactFilter || (c.status || "new") === contactFilter)
      .filter(c => !contactCat || (c.category || "") === contactCat)
  );

  if (rows.length === 0) {
    adminContactList.innerHTML = `<div class="empty-state">該当する報告はありません</div>`;
    return;
  }

  let lastCat = null;
  adminContactList.innerHTML = rows.map(c => {
    let head = "";
    if (contactSort === "category" && (c.category || "") !== lastCat) {
      lastCat = c.category || "";
      const count = rows.filter(x => (x.category || "") === lastCat).length;
      head = `<div class="group-head">${escapeHtml(categoryLabel(lastCat))}<span>${count}件</span></div>`;
    }
    const when = c.created_at ? new Date(c.created_at).toLocaleString("ja-JP") : "";
    return head + `
      <div class="contact-row" data-id="${escapeAttr(c._id)}">
        <div class="c-main">
          <div class="c-title">
            <span class="status-dot" style="background:${escapeAttr(reportStatusOf(c.status || "new").color)};"></span>
            <span class="c-number">${c.number ? "#" + String(c.number).padStart(4, "0") : "#----"}</span>
            ${escapeHtml(c.title || "（タイトルなし）")}
          </div>
          ${c.content ? `<div class="c-body">${escapeHtml(c.content)}</div>` : ""}
          <div class="c-meta">
            <span>${escapeHtml(categoryLabel(c.category))}</span>
            <span>${c.version ? "Mod v" + escapeHtml(String(c.version)) : "Modバージョン不明"}</span>
            ${c.au_version ? `<span>本体 ${escapeHtml(c.au_version)}</span>` : ""}
            ${c.platform ? `<span class="c-platform">${escapeHtml(c.platform)}</span>` : ""}
            ${c.friendcode ? `<span>FC: ${escapeHtml(c.friendcode)}</span>` : ""}
            <span>${escapeHtml(when)}</span>
            ${c.log_url ? `<a class="log-btn" href="${escapeAttr(c.log_url)}" target="_blank" rel="noopener">ログを開く</a>` : ""}
            ${c.log_doc ? `<button type="button" class="log-btn c-log" data-log="${escapeAttr(c.log_doc)}">ログを見る</button>` : ""}
          </div>
        </div>
        <select class="c-status">${reportStatusOptions(c.status || "new")}</select>
        <button class="btn secondary c-delete" title="この報告を削除">削除</button>
      </div>`;
  }).join("");

  adminContactList.querySelectorAll(".c-status").forEach(sel => {
    sel.addEventListener("change", (e) => {
      setContactStatus(e.target.closest(".contact-row").dataset.id, e.target.value);
    });
  });
  adminContactList.querySelectorAll(".c-delete").forEach(btn => {
    btn.addEventListener("click", (e) => removeContact(e.target.closest(".contact-row").dataset.id));
  });
  adminContactList.querySelectorAll(".c-log").forEach(btn => {
    btn.addEventListener("click", (e) => openLog(e.target.dataset.log));
  });
}

const logOverlay = document.getElementById("log-overlay");
const logBody = document.getElementById("log-panel-body");
const logTitle = document.getElementById("log-panel-title");
let currentLog = { name: "log.txt", text: "" };

function safeFileNamePart(text, max = 40) {
  return String(text || "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "")
    .replace(/\s+/g, "_")
    .trim()
    .slice(0, max);
}

function fileStamp(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function buildLogFileName(logData, logId, report) {
  const raw = logData.filename || `log_${logId}.txt`;
  const known = raw.match(/^(.*)(.(?:log|txt))$/i);
  const stem = known ? known[1] : raw;
  const ext = known ? known[2].toLowerCase() : ".txt";

  const parts = [];
  if (report && report.title) parts.push(safeFileNamePart(report.title));
  parts.push(safeFileNamePart(stem));

  const stamp = fileStamp(logData.created_at);
  if (stamp) parts.push(stamp);

  return parts.filter(Boolean).join("_") + ext;
}

async function loadLogParts(groupId) {
  const snap = await getDocs(query(collection(db, "logs"), where("group", "==", groupId)));
  const parts = snap.docs
    .map(d => ({ part: Number(d.data().part) || 1, text: d.data().text || "" }))
    .sort((a, b) => a.part - b.part);
  return parts.map(p => p.text).join("");
}

async function openLog(logId) {
  logTitle.textContent = "読み込み中...";
  logBody.textContent = "";
  logOverlay.style.display = "flex";
  try {
    const snap = await getDoc(doc(db, "logs", logId));
    if (!snap.exists()) {
      logTitle.textContent = "ログが見つかりません";
      return;
    }
    const d = snap.data();
    const total = Number(d.total) || 1;

    let text = d.text || "";
    if (total > 1) text = await loadLogParts(logId);

    const report = allContacts.find(c => c.log_doc === logId);
    currentLog = { name: buildLogFileName(d, logId, report), text };

    const when = d.created_at ? new Date(d.created_at).toLocaleString("ja-JP") : "";
    logTitle.textContent = `${currentLog.name}（${formatChars(text.length)} / ${when}）`;

    const PREVIEW_CHARS = 200000;
    const shown = text.length > PREVIEW_CHARS
      ? text.slice(0, PREVIEW_CHARS) +
        "\n\n────────\n（長いため以降は省略しています。全文はダウンロードしてご覧ください）"
      : text;

    logBody.innerHTML = shown
      .split("\n")
      .map(line => `<span class="log-line">${escapeHtml(line) || "&nbsp;"}</span>`)
      .join("");
  } catch (err) {
    console.error(err);
    logTitle.textContent = "読み込みに失敗しました";
  }
}

document.getElementById("log-close").addEventListener("click", () => {
  logOverlay.style.display = "none";
});
logOverlay.addEventListener("click", (e) => {
  if (e.target === logOverlay) logOverlay.style.display = "none";
});

document.getElementById("log-download").addEventListener("click", () => {
  if (!currentLog.text) { toast("保存できるログがありません"); return; }
  const blob = new Blob([currentLog.text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;

  a.download = currentLog.name;
  a.click();
  URL.revokeObjectURL(url);
});

function reportStatusOptions(selected) {
  const list = getSite().report_statuses;
  const opts = list.map(st =>
    `<option value="${escapeAttr(st.key)}" ${selected === st.key ? "selected" : ""}>${escapeHtml(st.label)}</option>`);

  if (selected && !list.some(st => st.key === selected)) {
    opts.push(`<option value="${escapeAttr(selected)}" selected>${escapeHtml(selected)}</option>`);
  }
  return opts.join("");
}

async function setContactStatus(contactId, status) {
  try {
    await updateDoc(doc(db, "contact", contactId), { status });
    toast(`「${reportStatusOf(status).label}」にしました`);
  } catch (err) {
    console.error(err);
    toast("更新に失敗しました");
  }
}

async function removeContact(contactId) {
  if (!confirm("この報告を削除します。元に戻せません。よろしいですか？")) return;
  try {
    await deleteDoc(doc(db, "contact", contactId));
    toast("削除しました");
  } catch (err) {
    console.error(err);
    toast("削除に失敗しました");
  }
}

const adminLogList = document.getElementById("admin-log-list");
let allLogs = [];
let logUnsub = null;

function subscribeLogs() {
  if (logUnsub) return;

  const q = query(collection(db, "logs"), orderBy("created_at", "desc"), limit(200));
  logUnsub = onSnapshot(q, (snap) => {
    const docs = snap.docs.map(d => ({ _id: d.id, ...d.data() }));

    const chars = {};
    docs.forEach(l => {
      const key = l.group || l._id;
      chars[key] = (chars[key] || 0) + (l.text ? l.text.length : 0);
    });

    allLogs = docs
      .filter(l => (Number(l.part) || 1) === 1)
      .map(l => ({ ...l, _chars: chars[l.group || l._id] || 0 }));
    renderLogs();
  }, (err) => {
    console.error(err);
    adminLogList.innerHTML = `<div class="empty-state">読み込みに失敗しました</div>`;
  });
}

// 「100千文字」とか出ちゃうので桁で単位を変える
function formatChars(count) {
  if (count >= 10000) return `${(count / 10000).toFixed(1)}万文字`;
  if (count >= 1000) return `${(count / 1000).toFixed(1)}千文字`;
  return `${count}文字`;
}

const LOG_SOURCE_LABELS = { "in-game": "ゲーム内", "web-file": "ファイル", "web-paste": "貼り付け" };

function renderLogs() {
  if (!isAdminUser || !adminLogList) return;
  if (allLogs.length === 0) {
    adminLogList.innerHTML = `<div class="empty-state">まだログはありません</div>`;
    return;
  }

  adminLogList.innerHTML = allLogs.map(l => {
    const when = l.created_at ? new Date(l.created_at).toLocaleString("ja-JP") : "";
    const chars = formatChars(l._chars ?? (l.text ? l.text.length : 0));
    return `
      <div class="log-row" data-id="${escapeAttr(l._id)}">
        <span class="l-main">
          <span class="l-name">${escapeHtml(l.filename || "log.txt")}</span>
          <span class="c-meta">
            <span>${escapeHtml(LOG_SOURCE_LABELS[l.source] || l.source || "不明")}</span>
            <span>${chars}</span>
            ${l.version ? `<span>v${escapeHtml(String(l.version))}</span>` : ""}
            ${l.friendcode ? `<span>FC: ${escapeHtml(l.friendcode)}</span>` : ""}
            <span>${escapeHtml(when)}</span>
          </span>
        </span>
        <button class="btn secondary l-open">開く</button>
        <button class="btn secondary l-del">削除</button>
      </div>`;
  }).join("");

  adminLogList.querySelectorAll(".l-open").forEach(b => b.addEventListener("click", (e) => {
    openLog(e.target.closest(".log-row").dataset.id);
  }));
  adminLogList.querySelectorAll(".l-del").forEach(b => b.addEventListener("click", async (e) => {
    const id = e.target.closest(".log-row").dataset.id;
    const total = Number(allLogs.find(l => l._id === id)?.total) || 1;
    if (!confirm("このログを削除します。元に戻せません。よろしいですか？")) return;
    try {
      if (total > 1) {
        const parts = await getDocs(query(collection(db, "logs"), where("group", "==", id)));
        for (const p of parts.docs) await deleteDoc(p.ref);
      } else {
        await deleteDoc(doc(db, "logs", id));
      }
      toast("削除しました");
    } catch (err) {
      console.error(err);
      toast("削除に失敗しました");
    }
  }));
}

document.getElementById("logs-reload").addEventListener("click", () => {
  if (logUnsub) { logUnsub(); logUnsub = null; }
  subscribeLogs();
});

const adminUserList = document.getElementById("admin-user-list");
let allAdmins = [];
let adminUnsub = null;

function subscribeAdmins() {
  if (adminUnsub) return;
  adminUnsub = onSnapshot(collection(db, "admins"), (snap) => {
    allAdmins = snap.docs.map(d => ({ _id: d.id, ...d.data() }));
    renderAdminUsers();
  }, (err) => {
    console.error(err);
    adminUserList.innerHTML = `<div class="empty-state">読み込みに失敗しました</div>`;
  });
}

function renderAdminUsers() {
  if (!isAdminUser || !adminUserList) return;
  const me = auth.currentUser ? auth.currentUser.uid : "";

  if (allAdmins.length === 0) {
    adminUserList.innerHTML = `<div class="empty-state">読み込み中...</div>`;
    return;
  }

  adminUserList.innerHTML = allAdmins.map(a => {
    const when = a.added_at ? new Date(a.added_at).toLocaleString("ja-JP") : "";
    const isMe = a._id === me;
    return `
      <div class="def-row" data-id="${escapeAttr(a._id)}">
        <span class="i-main">
          <span class="l-name">${escapeHtml(a.label || "（名前なし）")}${isMe ? "（自分）" : ""}</span>
          <span class="def-key">${escapeHtml(a._id)}</span>
        </span>
        <span class="c-meta"><span>${escapeHtml(when)}</span></span>
        <span>
          <button class="btn secondary a-del" ${isMe ? "disabled title=\"自分は削除できません\"" : ""}>削除</button>
        </span>
      </div>`;
  }).join("");

  adminUserList.querySelectorAll(".a-del").forEach(b => b.addEventListener("click", async (e) => {
    const id = e.target.closest(".def-row").dataset.id;
    if (allAdmins.length <= 1) { toast("最後の管理者は削除できません"); return; }
    if (!confirm("この管理者を削除します。よろしいですか？")) return;
    try {
      await deleteDoc(doc(db, "admins", id));
      toast("削除しました");
    } catch (err) {
      console.error(err);
      toast("削除に失敗しました");
    }
  }));
}

const inviteList = document.getElementById("invite-list");
let allInvites = [];
let inviteUnsub = null;

function subscribeInvites() {
  if (inviteUnsub) return;
  inviteUnsub = onSnapshot(collection(db, "invites"), (snap) => {
    allInvites = snap.docs.map(d => ({ _id: d.id, ...d.data() }));
    renderInvites();
  }, (err) => {
    console.error(err);
    inviteList.innerHTML = `<div class="empty-state">読み込みに失敗しました</div>`;
  });
}

function makeInviteCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const code = [...bytes].map(b => chars[b % chars.length]).join("");
  return code.slice(0, 4) + "-" + code.slice(4);
}

function renderInvites() {
  if (!isAdminUser || !inviteList) return;
  const rows = [...allInvites].sort((a, b) =>
    String(b.created_at || "").localeCompare(String(a.created_at || "")));

  if (rows.length === 0) {
    inviteList.innerHTML = `<div class="empty-state">発行済みのコードはありません</div>`;
    return;
  }

  inviteList.innerHTML = rows.map(v => {
    const when = v.created_at ? new Date(v.created_at).toLocaleString("ja-JP") : "";
    return `
      <div class="def-row" data-id="${escapeAttr(v._id)}">
        <span class="i-main">
          <span class="invite-code">${escapeHtml(v._id)}</span>
          <span class="def-key">${escapeHtml(v.label || "")}</span>
        </span>
        <span class="c-meta"><span>${v.used ? "使用済み" : "未使用"}</span><span>${escapeHtml(when)}</span></span>
        <span style="display:flex; gap:6px;">
          <button class="btn secondary v-copy" ${v.used ? "disabled" : ""}>コピー</button>
          <button class="btn secondary v-del">削除</button>
        </span>
      </div>`;
  }).join("");

  inviteList.querySelectorAll(".v-copy").forEach(b => b.addEventListener("click", async (e) => {
    const code = e.target.closest(".def-row").dataset.id;
    try {
      await navigator.clipboard.writeText(code);
      toast("コピーしました");
    } catch {
      toast(code);
    }
  }));

  inviteList.querySelectorAll(".v-del").forEach(b => b.addEventListener("click", async (e) => {
    const code = e.target.closest(".def-row").dataset.id;
    try {
      await deleteDoc(doc(db, "invites", code));
      toast("削除しました");
    } catch (err) {
      console.error(err);
      toast("削除に失敗しました");
    }
  }));
}

document.getElementById("invite-create").addEventListener("click", async () => {
  const labelInput = document.getElementById("invite-label");
  const code = makeInviteCode();
  try {
    await setDoc(doc(db, "invites", code), {
      used: false,
      label: labelInput.value.trim(),
      created_at: new Date().toISOString(),
      created_by: auth.currentUser ? auth.currentUser.uid : "",
    });
    labelInput.value = "";
    toast(`発行しました: ${code}`);
  } catch (err) {
    console.error(err);
    toast("発行に失敗しました");
  }
});

const webhookList = document.getElementById("webhook-list");
const webhookNote = document.getElementById("webhook-note");

onWebhookConfig(() => renderWebhooks());

function maskUrl(url) {
  if (url.length <= 48) return url;
  return url.slice(0, 40) + "…" + url.slice(-6);
}

function renderWebhookCategoryChoices() {
  const box = document.getElementById("webhook-cats");
  if (!box) return;
  const checked = new Set([...box.querySelectorAll("input:checked")].map(i => i.value));
  box.innerHTML = getSite().categories.map(c => `
    <label class="webhook-check">
      <input type="checkbox" value="${escapeAttr(c.key)}" ${checked.has(c.key) ? "checked" : ""}>
      ${escapeHtml(c.label)}
    </label>`).join("");
}

function categoryChips(endpoint, index) {
  const cats = Array.isArray(endpoint.categories) ? endpoint.categories : [];
  return getSite().categories.map(c => `
    <label class="webhook-check">
      <input type="checkbox" class="w-cat" data-index="${index}" value="${escapeAttr(c.key)}"
        ${cats.includes(c.key) ? "checked" : ""}>
      ${escapeHtml(c.label)}
    </label>`).join("");
}

function renderWebhooks() {
  if (!isAdminUser || !webhookList) return;
  renderWebhookCategoryChoices();
  const endpoints = getWebhookEndpoints();
  webhookNote.textContent = "Webhook URLはサイト訪問者からも読み取れる場所に保存されます。悪用された場合はDiscord側でURLを再発行してください。";

  if (endpoints.length === 0) {
    webhookList.innerHTML = `<div class="empty-state">登録されているWebhookはありません</div>`;
    return;
  }

  webhookList.innerHTML = endpoints.map((w, i) => {
    const on = w.enabled !== false;
    return `
    <div class="webhook-row ${on ? "" : "is-off"}" data-index="${i}">
      <span class="w-url">${escapeHtml(maskUrl(w.url || ""))}</span>
      <span class="w-state ${on ? "on" : "off"}">${on ? "有効" : "無効"}</span>
      <span>${escapeHtml(w.type === "json" ? "汎用JSON" : "Discord")}</span>
      <span>${(w.events || []).map(ev => EVENT_LABELS[ev] || ev).join(" / ") || "なし"}</span>
      <span style="display:flex; gap:6px;">
        <button class="btn ${on ? "secondary" : ""} w-toggle">${on ? "無効化" : "有効化"}</button>
        <button class="btn secondary w-test">テスト</button>
        <button class="btn secondary w-delete">削除</button>
      </span>
      <span class="webhook-cats row-cats">
        <span class="cats-label">種類: ${(w.categories || []).length === 0 ? "すべて" : ""}</span>
        ${categoryChips(w, i)}
      </span>
    </div>`;
  }).join("");

  webhookList.querySelectorAll(".w-cat").forEach(box => {
    box.addEventListener("change", (e) => {
      const i = Number(e.target.dataset.index);
      const list = getWebhookEndpoints();
      const cats = new Set(Array.isArray(list[i].categories) ? list[i].categories : []);
      if (e.target.checked) cats.add(e.target.value); else cats.delete(e.target.value);
      list[i].categories = [...cats];
      saveWebhooks(list);
    });
  });

  webhookList.querySelectorAll(".w-toggle").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const i = Number(e.target.closest(".webhook-row").dataset.index);
      const list = getWebhookEndpoints();
      list[i].enabled = list[i].enabled === false;
      saveWebhooks(list);
      toast(list[i].enabled ? "有効にしました" : "無効にしました");
    });
  });
  webhookList.querySelectorAll(".w-delete").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const i = Number(e.target.closest(".webhook-row").dataset.index);
      const list = getWebhookEndpoints();
      list.splice(i, 1);
      saveWebhooks(list);
    });
  });
  webhookList.querySelectorAll(".w-test").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      const i = Number(e.target.closest(".webhook-row").dataset.index);
      const endpoint = getWebhookEndpoints()[i];
      try {
        await fetch(endpoint.url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: webhookBody(endpoint, "test", { heading: "テスト通知", title: "管理者ページからの送信テストです" }),
        });
        toast("テスト通知を送信しました");
      } catch (err) {
        console.error(err);
        toast("テスト送信に失敗しました（URLとCORS設定を確認してください）");
      }
    });
  });
}

async function saveWebhooks(list) {
  setWebhookEndpoints(list);
  try {
    await setDoc(doc(db, "config", "webhooks"), {
      endpoints: list,
      updated_at: new Date().toISOString(),
    });
    toast("Webhook設定を保存しました");
  } catch (err) {
    console.error(err);
    toast("保存に失敗しました（管理者権限を確認してください）");
  }
  renderWebhooks();
}

document.getElementById("webhook-add").addEventListener("click", () => {
  const urlInput = document.getElementById("webhook-url");
  const url = urlInput.value.trim();
  if (!url.startsWith("https://")) { toast("https:// で始まるURLを入力してください"); return; }

  const events = [];
  if (document.getElementById("webhook-ev-report").checked) events.push("report");
  if (document.getElementById("webhook-ev-log").checked) events.push("log");
  if (events.length === 0) { toast("通知するイベントを1つ以上選んでください"); return; }

  const list = getWebhookEndpoints().slice();
  const categories = [...document.querySelectorAll("#webhook-cats input:checked")].map(i => i.value);
  list.push({
    url,
    type: document.getElementById("webhook-type").value,
    events,
    categories,
    enabled: true,
  });
  document.querySelectorAll("#webhook-cats input:checked").forEach(i => { i.checked = false; });
  urlInput.value = "";
  saveWebhooks(list);
});
