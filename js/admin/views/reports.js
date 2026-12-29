import { doc, updateDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "../../shared/firebase.js";
import { getSite, reportStatusOf, categoryLabel } from "../../shared/site.js";
import { store } from "../store.js";
import { openLog } from "../logviewer.js";
import { $, $$, esc, toast, confirmBox, fmtDateTime, empty, skeleton, ICONS } from "../ui.js";

const S = { q: "", sort: "category", cat: "", status: "" };
let root;

function statusOptions(selected) {
  const list = getSite().report_statuses;
  const opts = list.map(st => `<option value="${esc(st.key)}" ${selected === st.key ? "selected" : ""}>${esc(reportStatusOf(st.key).label)}</option>`);
  if (selected && !list.some(st => st.key === selected)) opts.push(`<option value="${esc(selected)}" selected>${esc(selected)}</option>`);
  return opts.join("");
}

function renderFilters() {
  const site = getSite();
  $("#rp-cat", root).innerHTML = `<option value="">すべての種類</option>` +
    site.categories.map(c => `<option value="${esc(c.key)}">${esc(categoryLabel(c.key))}</option>`).join("");
  $("#rp-cat", root).value = S.cat;
  renderStats();
}

function renderStats() {
  const list = getSite().report_statuses;
  const counts = {};
  store.contacts.forEach(c => { const k = c.status || "new"; counts[k] = (counts[k] || 0) + 1; });
  $("#rp-stats", root).innerHTML =
    `<button class="stat ${S.status === "" ? "on" : ""}" data-st=""><b>${store.contacts.length}</b><span>すべて</span></button>` +
    list.map(st => `
      <button class="stat ${S.status === st.key ? "on" : ""}" data-st="${esc(st.key)}" style="--st:${esc(st.color || "#9aa1ae")}">
        <b>${counts[st.key] || 0}</b><span><i class="dot"></i>${esc(reportStatusOf(st.key).label)}</span>
      </button>`).join("");
}

function sorted(rows) {
  const byNew = (a, b) => String(b.created_at || "").localeCompare(String(a.created_at || ""));
  const stOrder = getSite().report_statuses.map(s => s.key);
  const catOrder = getSite().categories.map(c => c.key);
  switch (S.sort) {
    case "old": return rows.sort((a, b) => -byNew(a, b));
    case "number": return rows.sort((a, b) => (Number(b.number) || 0) - (Number(a.number) || 0));
    case "status": return rows.sort((a, b) => (stOrder.indexOf(a.status || "new") - stOrder.indexOf(b.status || "new")) || byNew(a, b));
    case "category": return rows.sort((a, b) => (catOrder.indexOf(a.category || "") - catOrder.indexOf(b.category || "")) || byNew(a, b));
    default: return rows.sort(byNew);
  }
}

function renderList() {
  const box = $("#rp-list", root);
  if (!store.ready.contacts) { box.innerHTML = skeleton(4); return; }
  if (store.ready.contacts === "error") { box.innerHTML = empty("読み込みに失敗しました"); return; }

  const q = S.q.trim().toLowerCase();
  const rows = sorted(store.contacts.filter(c =>
    (!S.status || (c.status || "new") === S.status) &&
    (!S.cat || (c.category || "") === S.cat) &&
    (!q || [c.title, c.content, c.friendcode, c.version, c.number, c.platform].some(v => String(v ?? "").toLowerCase().includes(q)))
  ));
  if (!rows.length) { box.innerHTML = empty("該当する報告はありません"); return; }

  let last = null;
  box.innerHTML = rows.map(c => {
    let head = "";
    if (S.sort === "category" && (c.category || "") !== last) {
      last = c.category || "";
      head = `<div class="group-head">${esc(categoryLabel(last))}<span>${rows.filter(x => (x.category || "") === last).length}件</span></div>`;
    }
    const st = reportStatusOf(c.status || "new");
    return head + `
      <article class="rp" data-id="${esc(c._id)}" style="--st:${esc(st.color || "#9aa1ae")}">
        <div>
          <div class="rp-title"><span class="rp-num">${c.number ? "#" + String(c.number).padStart(4, "0") : "#----"}</span>${esc(c.title || "（タイトルなし）")}</div>
          ${c.content ? `<div class="rp-body" data-act="expand">${esc(c.content)}</div>` : ""}
          <div class="meta">
            <span class="chip">${esc(categoryLabel(c.category))}</span>
            <span class="chip">${c.version ? "Mod v" + esc(String(c.version)) : "Modバージョン不明"}</span>
            ${c.au_version ? `<span class="chip">本体 ${esc(c.au_version)}</span>` : ""}
            ${c.platform ? `<span class="chip">${esc(c.platform)}</span>` : ""}
            ${c.friendcode ? `<span class="chip">FC: ${esc(c.friendcode)}</span>` : ""}
            <span class="chip">${esc(fmtDateTime(c.created_at))}</span>
            ${c.log_url ? `<a class="chip" href="${esc(c.log_url)}" target="_blank" rel="noopener">ログを開く</a>` : ""}
            ${c.log_doc ? `<button class="chip" type="button" data-act="log" data-log="${esc(c.log_doc)}">ログを見る</button>` : ""}
          </div>
        </div>
        <div class="rp-side">
          <select class="c-status" aria-label="状態">${statusOptions(c.status || "new")}</select>
          <button class="btn sm danger" type="button" data-act="del">削除</button>
        </div>
      </article>`;
  }).join("");
}

async function onClick(e) {
  const stat = e.target.closest(".stat");
  if (stat) { S.status = stat.dataset.st === S.status ? "" : stat.dataset.st; renderStats(); renderList(); return; }

  const el = e.target.closest("[data-act]");
  if (!el) return;
  const card = el.closest(".rp");
  const id = card && card.dataset.id;

  if (el.dataset.act === "expand") card.classList.toggle("open");
  if (el.dataset.act === "log") openLog(el.dataset.log);
  if (el.dataset.act === "del") {
    if (!await confirmBox("この報告を削除します。元に戻せません。よろしいですか？", { ok: "削除する", danger: true })) return;
    try { await deleteDoc(doc(db, "contact", id)); toast("削除しました"); }
    catch (err) { console.error(err); toast("削除に失敗しました"); }
  }
}

async function onChange(e) {
  if (!e.target.classList.contains("c-status")) return;
  const id = e.target.closest(".rp").dataset.id;
  e.target.blur(); // 操作が終わったので、一覧の再描画を止めないようにする
  try {
    await updateDoc(doc(db, "contact", id), { status: e.target.value });
    toast(`「${reportStatusOf(e.target.value).label}」にしました`);
  } catch (err) { console.error(err); toast("更新に失敗しました"); }
}

export default {
  keys: ["contacts", "site"],
  mount(el) {
    root = el;
    root.innerHTML = `
      <div class="stats" id="rp-stats"></div>
      <div class="toolbar">
        <div class="search grow">${ICONS.search}<input type="search" id="rp-q" placeholder="タイトル・内容・番号・FCで検索" autocomplete="off"></div>
        <select id="rp-sort" aria-label="並び順">
          <option value="category">種類ごと</option><option value="new">新しい順</option><option value="old">古い順</option>
          <option value="number">番号順</option><option value="status">状態ごと</option>
        </select>
        <select id="rp-cat" aria-label="種類"></select>
      </div>
      <div id="rp-list"></div>`;
    $("#rp-q", root).value = S.q;
    $("#rp-sort", root).value = S.sort;
    $("#rp-q", root).addEventListener("input", (e) => { S.q = e.target.value; renderList(); });
    $("#rp-sort", root).addEventListener("change", (e) => { S.sort = e.target.value; renderList(); });
    $("#rp-cat", root).addEventListener("change", (e) => { S.cat = e.target.value; renderList(); });
    root.addEventListener("click", onClick);
    root.addEventListener("change", onChange);
    renderFilters();
    renderList();
  },
  render(key) {
    if (key === "site") { renderFilters(); }
    if (key === "contacts") renderStats();
    // 状態の変更中にセレクトが閉じてしまわないよう、操作中は一覧を作り直さない
    const a = document.activeElement;
    if (a && a.classList && a.classList.contains("c-status")) return;
    renderList();
  },
};
