import { doc, setDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "../../shared/firebase.js";
import { getSite } from "../../shared/site.js";
import { store } from "../store.js";
import { $, esc, toast, confirmBox, isTyping, withBusy } from "../ui.js";

let root;

async function saveSite(patch) {
  try {
    await setDoc(doc(db, "config", "site"), { ...getSite(), ...patch });
    toast("設定を保存しました");
  } catch (err) { console.error(err); toast("保存に失敗しました（管理者権限を確認してください）"); }
}
const clone = (list) => list.map(x => ({ ...x }));

function render() {
  if (isTyping(root)) return;
  const site = getSite();

  $("#st-list", root).innerHTML = site.report_statuses.map((s, i) => `
    <div class="def status" data-i="${i}">
      <input type="text" class="rs-label" value="${esc(s.label)}" placeholder="表示名" aria-label="表示名">
      <input type="text" class="rs-label-en" value="${esc(s.label_en || "")}" placeholder="English" aria-label="English">
      <input type="color" class="rs-color" value="${esc(s.color || "#9aa1ae")}" aria-label="色">
      <span class="key">${esc(s.key)}</span>
      <span style="display:flex;gap:6px">
        <button class="btn sm" data-act="rs-save" type="button">保存</button>
        <button class="btn sm danger" data-act="rs-del" type="button" ${site.report_statuses.length <= 1 ? "disabled" : ""}>削除</button>
      </span>
    </div>`).join("");

  $("#cat-list", root).innerHTML = site.categories.map((c, i) => `
    <div class="def cat" data-i="${i}">
      <input type="text" class="c-label" value="${esc(c.label)}" placeholder="表示名" aria-label="表示名">
      <input type="text" class="c-label-en" value="${esc(c.label_en || "")}" placeholder="English" aria-label="English">
      <input type="text" class="c-hint" value="${esc(c.hint || "")}" placeholder="詳細欄の記入例" aria-label="記入例">
      <input type="text" class="c-hint-en" value="${esc(c.hint_en || "")}" placeholder="English" aria-label="記入例 English">
      <label class="check"><input type="checkbox" class="c-version" ${c.version !== false ? "checked" : ""}> バージョン選択</label>
      <span class="key">${esc(c.key)}</span>
      <span style="display:flex;gap:6px">
        <button class="btn sm" data-act="c-save" type="button">保存</button>
        <button class="btn sm danger" data-act="c-del" type="button" ${site.categories.length <= 1 ? "disabled" : ""}>削除</button>
      </span>
    </div>`).join("");
}

async function onClick(e) {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const row = b.closest(".def");
  const i = row ? Number(row.dataset.i) : -1;
  const q = (s) => $(s, row);
  const site = getSite();

  switch (b.dataset.act) {
    case "rs-save": {
      const next = clone(site.report_statuses);
      next[i].label = q(".rs-label").value.trim() || next[i].key;
      next[i].label_en = q(".rs-label-en").value.trim();
      next[i].color = q(".rs-color").value;
      return withBusy(b, () => saveSite({ report_statuses: next }));
    }
    case "rs-del": {
      const next = clone(site.report_statuses);
      const removed = next.splice(i, 1)[0];
      const used = store.contacts.filter(c => (c.status || "new") === removed.key).length;
      if (used > 0 && !await confirmBox(`この区分の報告が ${used} 件あります。削除すると「${removed.key}」と表示されます。続けますか？`, { ok: "削除する", danger: true })) return;
      return saveSite({ report_statuses: next });
    }
    case "rs-add": {
      const input = $("#rs-new-label", root);
      const label = input.value.trim();
      if (!label) { toast("表示名を入力してください"); return; }
      const next = clone(site.report_statuses);
      next.push({
        key: "r" + Date.now().toString(36), label,
        label_en: $("#rs-new-en", root).value.trim(), color: $("#rs-new-color", root).value,
      });
      input.value = ""; $("#rs-new-en", root).value = "";
      return withBusy(b, () => saveSite({ report_statuses: next }));
    }
    case "c-save": {
      const list = clone(site.categories);
      list[i].label = q(".c-label").value.trim() || list[i].key;
      list[i].label_en = q(".c-label-en").value.trim();
      list[i].version = q(".c-version").checked;
      list[i].hint = q(".c-hint").value.trim();
      list[i].hint_en = q(".c-hint-en").value.trim();
      return withBusy(b, () => saveSite({ categories: list }));
    }
    case "c-del": {
      const list = clone(site.categories);
      list.splice(i, 1);
      return saveSite({ categories: list });
    }
    case "c-add": {
      const input = $("#c-new-label", root);
      const label = input.value.trim();
      if (!label) { toast("表示名を入力してください"); return; }
      const list = clone(site.categories);
      list.push({
        key: "c" + Date.now().toString(36), label,
        label_en: $("#c-new-en", root).value.trim(),
        version: $("#c-new-version", root).checked,
        hint: $("#c-new-hint", root).value.trim(),
        hint_en: $("#c-new-hint-en", root).value.trim(),
      });
      ["#c-new-label", "#c-new-en", "#c-new-hint", "#c-new-hint-en"].forEach(s => { $(s, root).value = ""; });
      return withBusy(b, () => saveSite({ categories: list }));
    }
  }
}

export default {
  keys: ["site"],
  mount(el) {
    root = el;
    root.innerHTML = `
      <div class="panel">
        <div class="panel-head"><h3>ステータス</h3></div>
        <p class="panel-note">報告の対応状況の区分です。色は報告一覧の左線とカウントに使われます。</p>
        <div class="panel-body flush" id="st-list"></div>
        <div class="add-form status">
          <input type="text" id="rs-new-label" placeholder="新しい区分の名前（例: 保留）" maxlength="20">
          <input type="text" id="rs-new-en" placeholder="English（任意）" maxlength="30">
          <input type="color" id="rs-new-color" value="#9aa1ae" aria-label="色">
          <button class="btn primary" data-act="rs-add" type="button">追加</button>
        </div>
      </div>
      <div class="panel">
        <div class="panel-head"><h3>カテゴリ</h3></div>
        <p class="panel-note">報告フォームの「種類」の選択肢を編集できます。</p>
        <div class="panel-body flush" id="cat-list"></div>
        <div class="add-form cat">
          <input type="text" id="c-new-label" placeholder="新しい種類の名前" maxlength="30">
          <input type="text" id="c-new-en" placeholder="English（任意）" maxlength="40">
          <input type="text" id="c-new-hint" placeholder="詳細欄の記入例（任意）" maxlength="60">
          <input type="text" id="c-new-hint-en" placeholder="English（任意）" maxlength="80">
          <label class="check"><input type="checkbox" id="c-new-version"> バージョン選択</label>
          <button class="btn primary" data-act="c-add" type="button">追加</button>
        </div>
      </div>`;
    root.addEventListener("click", onClick);
    render();
  },
  render,
};
