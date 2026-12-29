import { doc, collection, setDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "../../shared/firebase.js";
import { store } from "../store.js";
import { $, $$, esc, toast, confirmBox, fmtDateTime, empty, skeleton, withBusy, ICONS } from "../ui.js";

const SEVERITY = { info: "お知らせ", warning: "注意", critical: "緊急" };
const ISSUE_STATUS = { investigating: "調査中", fixing: "修正中", fixed: "修正済み", workaround: "回避策あり" };

let root, drawer = null, editingId = null, issues = [];

function renderList() {
  const box = $("#ann-list", root);
  if (!store.ready.announcements) { box.innerHTML = skeleton(3); return; }
  if (store.ready.announcements === "error") { box.innerHTML = empty("読み込みに失敗しました"); return; }
  if (!store.announcements.length) { box.innerHTML = empty("お知らせはありません"); return; }

  box.innerHTML = store.announcements.map(a => {
    const sev = SEVERITY[a.severity] ? a.severity : "info";
    const chip = a.published ? `<span class="chip ${sev}">${SEVERITY[sev]}</span>` : `<span class="chip off">非公開</span>`;
    const n = Array.isArray(a.issues) ? a.issues.length : 0;
    return `
      <div class="row" data-id="${esc(a.id)}">
        <div class="grow">
          <div class="name trunc">${chip} ${esc(a.title || "(無題)")}</div>
          <div class="sub">更新 ${esc(fmtDateTime(a.updated_at))}${n ? ` ・ 不具合 ${n}件` : ""}</div>
        </div>
        <div class="acts">
          <button class="btn sm" data-act="toggle" type="button">${a.published ? "非公開にする" : "公開する"}</button>
          <button class="btn sm" data-act="edit" type="button">編集</button>
          <button class="btn sm danger" data-act="del" type="button">削除</button>
        </div>
      </div>`;
  }).join("");
}

async function onListClick(e) {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const id = b.closest(".row").dataset.id;
  const item = store.announcements.find(x => x.id === id);
  if (!item) return;

  if (b.dataset.act === "edit") openEditor(item);
  if (b.dataset.act === "toggle") {
    try {
      const { id: _id, _id: _x, ...rest } = item;
      await setDoc(doc(db, "announcements", id), { ...rest, published: !item.published, updated_at: new Date().toISOString() });
      toast(item.published ? "非公開にしました" : "公開しました");
    } catch (err) { console.error(err); toast("更新に失敗しました（管理者権限を確認してください）"); }
  }
  if (b.dataset.act === "del") {
    if (!await confirmBox(`「${item.title || "(無題)"}」を削除しますか？`, { ok: "削除する", danger: true })) return;
    try { await deleteDoc(doc(db, "announcements", id)); toast("削除しました"); }
    catch (err) { console.error(err); toast("削除に失敗しました"); }
  }
}

/* ---------- 編集ドロワー ---------- */
const toLocal = (iso) => {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d)) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocal = (v) => { const d = v ? new Date(v) : null; return !d || isNaN(d) ? "" : d.toISOString(); };

function closeEditor() {
  if (drawer) { document.removeEventListener("keydown", onKey); drawer.remove(); drawer = null; }
  editingId = null; issues = [];
}
const onKey = (e) => { if (e.key === "Escape") closeEditor(); };

function syncIssues() {
  $$(".issue", drawer).forEach(row => {
    const i = Number(row.dataset.i);
    if (!issues[i]) return;
    issues[i] = {
      title: $(".i-title", row).value.trim(), title_en: $(".i-title-en", row).value.trim(),
      body: $(".i-body", row).value.trim(), body_en: $(".i-body-en", row).value.trim(),
      status: $(".i-status", row).value,
    };
  });
}

function renderIssues() {
  const box = $("#ann-issues", drawer);
  if (!issues.length) { box.innerHTML = `<div class="sub" style="color:var(--text-dim);margin-bottom:8px">不具合の項目はありません</div>`; return; }
  box.innerHTML = issues.map((it, i) => `
    <div class="issue" data-i="${i}">
      <input type="text" class="i-title" placeholder="不具合名" maxlength="80" value="${esc(it.title || "")}">
      <input type="text" class="i-title-en" placeholder="Issue (English)" maxlength="80" value="${esc(it.title_en || "")}">
      <select class="i-status">${Object.entries(ISSUE_STATUS).map(([k, v]) => `<option value="${k}" ${it.status === k ? "selected" : ""}>${v}</option>`).join("")}</select>
      <button class="btn danger icon i-del" type="button" aria-label="削除">${ICONS.close}</button>
      <textarea class="i-body i-body-jp" placeholder="不具合の本文" maxlength="1000" rows="3">${esc(it.body || "")}</textarea>
      <textarea class="i-body-en i-body-en" placeholder="Issue details (English)" maxlength="1200" rows="3">${esc(it.body_en || "")}</textarea>
    </div>`).join("");
}

function openEditor(item) {
  closeEditor();
  editingId = item ? item.id : null;
  const a = item || {};
  issues = Array.isArray(a.issues) ? a.issues.map(i => ({ ...i })) : [];

  drawer = document.createElement("div");
  drawer.className = "overlay right";
  drawer.innerHTML = `
    <div class="drawer" role="dialog" aria-modal="true">
      <div class="drawer-head">
        <h3>${item ? "お知らせを編集" : "お知らせを作成"}</h3>
        <button class="btn icon" data-a="close" type="button" aria-label="閉じる">${ICONS.close}</button>
      </div>
      <div class="drawer-body">
        <div class="form-grid">
          <label class="field">タイトル（日本語）<input type="text" id="f-title" maxlength="80" value="${esc(a.title || "")}"></label>
          <label class="field">Title (English)<input type="text" id="f-title-en" maxlength="80" value="${esc(a.title_en || "")}"></label>
          <label class="field">重要度
            <select id="f-severity">${Object.entries(SEVERITY).map(([k, v]) => `<option value="${k}" ${(SEVERITY[a.severity] ? a.severity : "info") === k ? "selected" : ""}>${v}</option>`).join("")}</select>
          </label>
          <label class="field">対象バージョン（カンマ区切り・空なら全て）<input type="text" id="f-versions" placeholder="例: 3.1.0.0, 3.0.9.0" value="${esc(Array.isArray(a.versions) ? a.versions.join(", ") : "")}"></label>
          <label class="field">表示開始（任意）<input type="datetime-local" id="f-starts" value="${esc(toLocal(a.starts_at))}"></label>
          <label class="field">表示終了（任意）<input type="datetime-local" id="f-ends" value="${esc(toLocal(a.ends_at))}"></label>
        </div>
        <label class="field" style="margin-top:14px">詳細（日本語）<textarea id="f-body" rows="5" maxlength="3000">${esc(a.body || "")}</textarea></label>
        <label class="field">Details (English)<textarea id="f-body-en" rows="5" maxlength="3000">${esc(a.body_en || "")}</textarea></label>
        <div class="sec-title">不具合の状況</div>
        <div id="ann-issues"></div>
        <button class="btn sm" id="issue-add" type="button">${ICONS.plus}項目を追加</button>
      </div>
      <div class="drawer-foot">
        <label class="check grow"><input type="checkbox" id="f-published" ${a.published ? "checked" : ""}> 公開する</label>
        <button class="btn" data-a="close" type="button">閉じる</button>
        <button class="btn primary" id="f-save" type="button">保存</button>
      </div>
    </div>`;
  document.body.appendChild(drawer);
  document.addEventListener("keydown", onKey);
  renderIssues();
  $("#f-title", drawer).focus();

  drawer.addEventListener("click", (e) => {
    if (e.target === drawer || e.target.closest("[data-a='close']")) { closeEditor(); return; }
    if (e.target.closest("#issue-add")) {
      syncIssues();
      issues.push({ title: "", title_en: "", body: "", body_en: "", status: "investigating" });
      renderIssues();
    }
    const del = e.target.closest(".i-del");
    if (del) { syncIssues(); issues.splice(Number(del.closest(".issue").dataset.i), 1); renderIssues(); }
  });
  $("#f-save", drawer).addEventListener("click", (e) => withBusy(e.currentTarget, save));
}

async function save() {
  syncIssues();
  const v = (id) => $("#" + id, drawer).value;
  const title = v("f-title").trim();
  if (!title) { toast("タイトルを入力してください"); return; }

  const startsAt = fromLocal(v("f-starts"));
  const endsAt = fromLocal(v("f-ends"));
  if (startsAt && endsAt && startsAt >= endsAt) { toast("表示終了は表示開始より後にしてください"); return; }

  const now = new Date().toISOString();
  const existing = store.announcements.find(x => x.id === editingId);
  const data = {
    title,
    title_en: v("f-title-en").trim(),
    body: v("f-body"),
    body_en: v("f-body-en"),
    severity: v("f-severity"),
    versions: v("f-versions").split(",").map(x => x.trim()).filter(Boolean),
    starts_at: startsAt,
    ends_at: endsAt,
    issues: issues.filter(i => i.title),
    published: $("#f-published", drawer).checked,
    created_at: (existing && existing.created_at) || now,
    updated_at: now,
  };
  try {
    const ref = editingId ? doc(db, "announcements", editingId) : doc(collection(db, "announcements"));
    await setDoc(ref, data);
    toast("保存しました");
    closeEditor();
  } catch (err) { console.error(err); toast("保存に失敗しました（管理者権限とルールのデプロイを確認してください）"); }
}

export default {
  keys: ["announcements"],
  mount(el) {
    root = el;
    root.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <h3>ニュース画面のお知らせ</h3>
          <button class="btn primary" id="ann-new" type="button">${ICONS.plus}新規作成</button>
        </div>
        <p class="panel-note">公開中のお知らせは、ニュース画面に追加で表示されます。</p>
        <div class="panel-body flush" id="ann-list"></div>
      </div>`;
    $("#ann-new", root).addEventListener("click", () => openEditor(null));
    $("#ann-list", root).addEventListener("click", onListClick);
    renderList();
  },
  render: renderList,
  unmount: closeEditor,
};
