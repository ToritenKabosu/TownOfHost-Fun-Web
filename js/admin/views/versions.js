import { doc, setDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "../../shared/firebase.js";
import { store } from "../store.js";
import { $, esc, toast, empty, skeleton } from "../ui.js";

let root;

function render() {
  const box = $("#v-list", root);
  if (!store.ready.versions) { box.innerHTML = skeleton(1); return; }
  box.innerHTML = store.versions.length
    ? `<div class="chips">${store.versions.map(v => `<span class="vchip" data-v="${esc(v)}">v${esc(v)}<button type="button" title="削除" aria-label="v${esc(v)} を削除">×</button></span>`).join("")}</div>`
    : empty("登録されているバージョンはありません");
}

async function add() {
  const input = $("#v-new", root);
  const v = input.value.trim();
  if (!v) { toast("バージョンを入力してください"); return; }
  try {
    await setDoc(doc(db, "mod_versions", v), { added_at: new Date().toISOString() });
    input.value = "";
    toast(`v${v} を追加しました`);
  } catch (err) { console.error(err); toast("追加に失敗しました（管理者権限を確認してください）"); }
}

export default {
  keys: ["versions"],
  mount(el) {
    root = el;
    root.innerHTML = `
      <div class="panel">
        <div class="panel-head"><h3>バージョン一覧</h3></div>
        <p class="panel-note">報告フォームで選べるModのバージョンです。</p>
        <div class="panel-body flush" id="v-list"></div>
        <div class="add-form one">
          <input type="text" id="v-new" placeholder="例: 3.1.0.0" maxlength="40">
          <button class="btn primary" id="v-add" type="button">追加</button>
        </div>
      </div>`;
    $("#v-add", root).addEventListener("click", add);
    $("#v-new", root).addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
    $("#v-list", root).addEventListener("click", async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const v = b.closest(".vchip").dataset.v;
      try { await deleteDoc(doc(db, "mod_versions", v)); toast(`v${v} を削除しました`); }
      catch (err) { console.error(err); toast("削除に失敗しました"); }
    });
    render();
  },
  render,
};
