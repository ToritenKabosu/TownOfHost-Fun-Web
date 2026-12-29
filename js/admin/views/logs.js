import { doc, deleteDoc, getDocs, collection, query, where } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "../../shared/firebase.js";
import { store } from "../store.js";
import { openLog } from "../logviewer.js";
import { esc, toast, confirmBox, fmtDateTime, formatChars, empty, skeleton } from "../ui.js";

const SOURCE = { "in-game": "ゲーム内", "web-file": "ファイル", "web-paste": "貼り付け" };
let root;

function render() {
  if (!store.ready.logs) { root.innerHTML = `<div class="panel">${skeleton(4)}</div>`; return; }
  if (store.ready.logs === "error") { root.innerHTML = `<div class="panel">${empty("読み込みに失敗しました")}</div>`; return; }
  if (!store.logs.length) { root.innerHTML = `<div class="panel">${empty("まだログはありません")}</div>`; return; }

  root.innerHTML = `<div class="panel"><div class="panel-body flush">` + store.logs.map(l => `
    <div class="row" data-id="${esc(l._id)}">
      <div class="grow">
        <div class="name">${esc(l.filename || "log.txt")}</div>
        <div class="meta">
          <span class="chip">${esc(SOURCE[l.source] || l.source || "不明")}</span>
          <span class="chip">${formatChars(l._chars ?? (l.text ? l.text.length : 0))}</span>
          ${l.version ? `<span class="chip">v${esc(String(l.version))}</span>` : ""}
          ${l.friendcode ? `<span class="chip">FC: ${esc(l.friendcode)}</span>` : ""}
          <span class="chip">${esc(fmtDateTime(l.created_at))}</span>
        </div>
      </div>
      <div class="acts">
        <button class="btn sm primary" data-act="open" type="button">開く</button>
        <button class="btn sm danger" data-act="del" type="button">削除</button>
      </div>
    </div>`).join("") + `</div></div>`;
}

async function onClick(e) {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const id = b.closest(".row").dataset.id;
  if (b.dataset.act === "open") { openLog(id); return; }
  if (!await confirmBox("このログを削除します。元に戻せません。よろしいですか？", { ok: "削除する", danger: true })) return;
  try {
    const total = Number((store.logs.find(l => l._id === id) || {}).total) || 1;
    if (total > 1) {
      const parts = await getDocs(query(collection(db, "logs"), where("group", "==", id)));
      for (const p of parts.docs) await deleteDoc(p.ref);
    } else {
      await deleteDoc(doc(db, "logs", id));
    }
    toast("削除しました");
  } catch (err) { console.error(err); toast("削除に失敗しました"); }
}

export default {
  keys: ["logs"],
  mount(el) { root = el; root.addEventListener("click", onClick); render(); },
  render,
};
