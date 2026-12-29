import { doc, setDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db, auth } from "../../shared/firebase.js";
import { store } from "../store.js";
import { $, esc, toast, confirmBox, fmtDateTime, empty, skeleton, withBusy } from "../ui.js";

let root;

function makeInviteCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const code = [...bytes].map(b => chars[b % chars.length]).join("");
  return code.slice(0, 4) + "-" + code.slice(4);
}

function render() {
  const me = auth.currentUser ? auth.currentUser.uid : "";

  const a = $("#adm-list", root);
  a.innerHTML = !store.ready.admins ? skeleton(2) : store.admins.map(x => `
    <div class="row" data-id="${esc(x._id)}">
      <div class="grow">
        <div class="name">${esc(x.github_login || x.label || "（名前なし）")}${x._id === me ? ` <span class="chip on">自分</span>` : ""}</div>
        <div class="sub"><span class="mono">${esc(x._id)}</span> ・ ${esc(fmtDateTime(x.added_at))}</div>
      </div>
      <div class="acts"><button class="btn sm danger" data-act="adm-del" type="button" ${x._id === me ? "disabled" : ""}>削除</button></div>
    </div>`).join("");

  const i = $("#inv-list", root);
  const rows = [...store.invites].sort((p, q) => String(q.created_at || "").localeCompare(String(p.created_at || "")));
  i.innerHTML = !store.ready.invites ? skeleton(1)
    : rows.length ? rows.map(v => `
      <div class="row" data-id="${esc(v._id)}">
        <div class="grow">
          <div class="code">${esc(v._id)}</div>
          <div class="sub">${esc(v.label || "")} ・ ${esc(fmtDateTime(v.created_at))}</div>
        </div>
        <span class="chip ${v.used ? "off" : "on"}">${v.used ? "使用済み" : "未使用"}</span>
        <div class="acts">
          <button class="btn sm" data-act="inv-copy" type="button" ${v.used ? "disabled" : ""}>コピー</button>
          <button class="btn sm danger" data-act="inv-del" type="button">削除</button>
        </div>
      </div>`).join("")
    : empty("発行済みのコードはありません");
}

async function onClick(e) {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const id = b.closest(".row") && b.closest(".row").dataset.id;

  if (b.dataset.act === "adm-del") {
    if (store.admins.length <= 1) { toast("最後の管理者は削除できません"); return; }
    if (!await confirmBox("この管理者を削除します。よろしいですか？", { ok: "削除する", danger: true })) return;
    try { await deleteDoc(doc(db, "admins", id)); toast("削除しました"); }
    catch (err) { console.error(err); toast("削除に失敗しました"); }
  }
  if (b.dataset.act === "inv-copy") {
    try { await navigator.clipboard.writeText(id); toast("コピーしました"); } catch { toast(id); }
  }
  if (b.dataset.act === "inv-del") {
    try { await deleteDoc(doc(db, "invites", id)); toast("削除しました"); }
    catch (err) { console.error(err); toast("削除に失敗しました"); }
  }
}

async function createInvite() {
  const input = $("#inv-label", root);
  const code = makeInviteCode();
  try {
    await setDoc(doc(db, "invites", code), {
      used: false, label: input.value.trim(),
      created_at: new Date().toISOString(),
      created_by: auth.currentUser ? auth.currentUser.uid : "",
    });
    input.value = "";
    toast(`発行しました: ${code}`);
  } catch (err) { console.error(err); toast("発行に失敗しました"); }
}

export default {
  keys: ["admins", "invites"],
  mount(el) {
    root = el;
    root.innerHTML = `
      <div class="panel">
        <div class="panel-head"><h3>管理者</h3></div>
        <p class="panel-note">ここに登録されたアカウントだけが、この画面を開けます。</p>
        <div class="panel-body flush" id="adm-list"></div>
      </div>
      <div class="panel">
        <div class="panel-head"><h3>招待コード</h3></div>
        <p class="panel-note">コードを渡した相手だけが管理者になれます。1回使うと無効になります。</p>
        <div class="panel-body flush" id="inv-list"></div>
        <div class="add-form team">
          <input type="text" id="inv-label" placeholder="ユーザー名（メモ用）" maxlength="40">
          <button class="btn primary" id="inv-create" type="button">コードを発行</button>
        </div>
      </div>`;
    root.addEventListener("click", onClick);
    $("#inv-create", root).addEventListener("click", (e) => withBusy(e.currentTarget, createInvite));
    render();
  },
  render,
};
