import {
  collection, doc, onSnapshot, setDoc, deleteDoc, getDoc
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { db, auth, toast, escapeHtml, escapeAttr } from "./common.js";

const SEVERITY_LABELS = { info: "お知らせ", warning: "注意", critical: "緊急" };
const SEVERITY_RANK = { critical: 2, warning: 1, info: 0 };
const STATUS_LABELS = {
  investigating: "調査中",
  fixing: "修正中",
  fixed: "修正済み",
  workaround: "回避策あり",
};

const listEl = document.getElementById("ann-list");
const editorEl = document.getElementById("ann-editor");
const issuesEl = document.getElementById("ann-issues");

let unsub = null;
let items = [];
let editingId = null;
let issueDrafts = [];

function stop() {
  if (unsub) { unsub(); unsub = null; }
  items = [];
  closeEditor();
  renderList();
}

function start() {
  if (unsub) return;
  unsub = onSnapshot(collection(db, "announcements"), (snap) => {
    items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    items.sort((a, b) =>
      (SEVERITY_RANK[b.severity] || 0) - (SEVERITY_RANK[a.severity] || 0)
      || String(b.updated_at || "").localeCompare(String(a.updated_at || "")));
    renderList();
  }, (err) => {
    console.error(err);
    listEl.innerHTML = `<div class="empty-state">読み込みに失敗しました</div>`;
  });
}

onAuthStateChanged(auth, async (user) => {
  if (!user || user.isAnonymous) { stop(); return; }
  try {
    const snap = await getDoc(doc(db, "admins", user.uid));
    if (snap.exists()) start(); else stop();
  } catch (err) {
    console.error(err);
    stop();
  }
});

function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  return d.toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" });
}

function renderList() {
  if (!listEl) return;
  if (items.length === 0) {
    listEl.innerHTML = `<div class="empty-state">お知らせはありません</div>`;
    return;
  }
  listEl.innerHTML = items.map(a => {
    const sev = SEVERITY_LABELS[a.severity] ? a.severity : "info";
    const state = a.published
      ? `<span class="ann-chip ${sev}">${SEVERITY_LABELS[sev]}</span>`
      : `<span class="ann-chip off">非公開</span>`;
    const issues = Array.isArray(a.issues) ? a.issues.length : 0;
    return `
      <div class="ann-row" data-id="${escapeAttr(a.id)}">
        <div class="ann-main">
          <div class="ann-name">${state}${escapeHtml(a.title || "(無題)")}</div>
          <div class="ann-meta">更新 ${escapeHtml(fmtDate(a.updated_at))}${issues ? ` ・ 不具合 ${issues}件` : ""}</div>
        </div>
        <div class="ann-actions">
          <button class="btn secondary" data-act="toggle">${a.published ? "非公開にする" : "公開する"}</button>
          <button class="btn secondary" data-act="edit">編集</button>
          <button class="btn secondary" data-act="delete">削除</button>
        </div>
      </div>`;
  }).join("");

  listEl.querySelectorAll("[data-act]").forEach(btn => btn.addEventListener("click", () => {
    const id = btn.closest(".ann-row").dataset.id;
    const item = items.find(x => x.id === id);
    if (!item) return;
    if (btn.dataset.act === "edit") openEditor(item);
    if (btn.dataset.act === "toggle") togglePublished(item);
    if (btn.dataset.act === "delete") removeItem(item);
  }));
}

async function togglePublished(item) {
  try {
    const { id, ...rest } = item;
    await setDoc(doc(db, "announcements", id), {
      ...rest,
      published: !item.published,
      updated_at: new Date().toISOString(),
    });
    toast(item.published ? "非公開にしました" : "公開しました");
  } catch (err) {
    console.error(err);
    toast("更新に失敗しました（管理者権限を確認してください）");
  }
}

async function removeItem(item) {
  if (!confirm(`「${item.title || "(無題)"}」を削除しますか？`)) return;
  try {
    await deleteDoc(doc(db, "announcements", item.id));
    if (editingId === item.id) closeEditor();
    toast("削除しました");
  } catch (err) {
    console.error(err);
    toast("削除に失敗しました");
  }
}

function toLocalInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fromLocalInput(value) {
  if (!value) return "";
  const d = new Date(value);
  return isNaN(d) ? "" : d.toISOString();
}

const field = (id) => document.getElementById(id);

function openEditor(item) {
  editingId = item ? item.id : null;
  const a = item || {};
  field("ann-editor-title").textContent = item ? "お知らせを編集" : "お知らせを作成";
  field("ann-title").value = a.title || "";
  field("ann-title-en").value = a.title_en || "";
  field("ann-summary").value = a.summary || "";
  field("ann-summary-en").value = a.summary_en || "";
  field("ann-severity").value = SEVERITY_LABELS[a.severity] ? a.severity : "info";
  field("ann-versions").value = Array.isArray(a.versions) ? a.versions.join(", ") : "";
  field("ann-starts").value = toLocalInput(a.starts_at);
  field("ann-ends").value = toLocalInput(a.ends_at);
  field("ann-body").value = a.body || "";
  field("ann-body-en").value = a.body_en || "";
  field("ann-published").checked = !!a.published;
  issueDrafts = Array.isArray(a.issues) ? a.issues.map(i => ({ ...i })) : [];
  renderIssues();
  editorEl.style.display = "";
  editorEl.scrollIntoView({ behavior: "smooth", block: "start" });
}

function closeEditor() {
  editingId = null;
  issueDrafts = [];
  if (editorEl) editorEl.style.display = "none";
}

function syncIssueDrafts() {
  issuesEl.querySelectorAll(".ann-issue").forEach(row => {
    const i = Number(row.dataset.i);
    if (!issueDrafts[i]) return;
    issueDrafts[i] = {
      title: row.querySelector(".i-title").value.trim(),
      title_en: row.querySelector(".i-title-en").value.trim(),
      body: row.querySelector(".i-body").value.trim(),
      body_en: row.querySelector(".i-body-en").value.trim(),
      status: row.querySelector(".i-status").value,
    };
  });
}

function renderIssues() {
  if (issueDrafts.length === 0) {
    issuesEl.innerHTML = `<div class="section-sub">不具合の項目はありません</div>`;
    return;
  }
  issuesEl.innerHTML = issueDrafts.map((it, i) => `
    <div class="ann-issue" data-i="${i}">
      <input type="text" class="i-title" placeholder="不具合名" maxlength="80" value="${escapeAttr(it.title || "")}">
      <input type="text" class="i-title-en" placeholder="Issue (English)" maxlength="80" value="${escapeAttr(it.title_en || "")}">
      <select class="i-status">
        ${Object.entries(STATUS_LABELS).map(([k, v]) =>
          `<option value="${k}" ${it.status === k ? "selected" : ""}>${v}</option>`).join("")}
      </select>
      <button class="btn secondary i-del">削除</button>
      <textarea class="i-body ann-issue-body" placeholder="不具合の本文" maxlength="1000" rows="3">${escapeHtml(it.body || "")}</textarea>
      <textarea class="i-body-en ann-issue-body-en" placeholder="Issue details (English)" maxlength="1200" rows="3">${escapeHtml(it.body_en || "")}</textarea>
    </div>
  `).join("");
  issuesEl.querySelectorAll(".i-del").forEach(btn => btn.addEventListener("click", () => {
    syncIssueDrafts();
    issueDrafts.splice(Number(btn.closest(".ann-issue").dataset.i), 1);
    renderIssues();
  }));
}

field("ann-issue-add").addEventListener("click", () => {
  syncIssueDrafts();
  issueDrafts.push({ title: "", title_en: "", body: "", body_en: "", status: "investigating" });
  renderIssues();
});

field("ann-new").addEventListener("click", () => openEditor(null));
field("ann-cancel").addEventListener("click", closeEditor);

field("ann-save").addEventListener("click", async () => {
  syncIssueDrafts();
  const title = field("ann-title").value.trim();
  if (!title) { toast("タイトルを入力してください"); return; }

  const startsAt = fromLocalInput(field("ann-starts").value);
  const endsAt = fromLocalInput(field("ann-ends").value);
  if (startsAt && endsAt && startsAt >= endsAt) {
    toast("表示終了は表示開始より後にしてください");
    return;
  }

  const now = new Date().toISOString();
  const existing = items.find(x => x.id === editingId);
  const data = {
    title,
    title_en: field("ann-title-en").value.trim(),
    summary: field("ann-summary").value.trim(),
    summary_en: field("ann-summary-en").value.trim(),
    body: field("ann-body").value,
    body_en: field("ann-body-en").value,
    severity: field("ann-severity").value,
    versions: field("ann-versions").value.split(",").map(v => v.trim()).filter(Boolean),
    starts_at: startsAt,
    ends_at: endsAt,
    issues: issueDrafts.filter(i => i.title),
    published: field("ann-published").checked,
    created_at: (existing && existing.created_at) || now,
    updated_at: now,
  };

  try {
    const ref = editingId
      ? doc(db, "announcements", editingId)
      : doc(collection(db, "announcements"));
    await setDoc(ref, data);
    toast("保存しました");
    closeEditor();
  } catch (err) {
    console.error(err);
    toast("保存に失敗しました（管理者権限とルールのデプロイを確認してください）");
  }
});
