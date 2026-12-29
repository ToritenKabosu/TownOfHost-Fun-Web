import { doc, setDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "../../shared/firebase.js";
import { getSite, getWebhookEndpoints, setWebhookEndpoints, webhookBody, EVENT_LABELS } from "../../shared/site.js";
import { $, $$, esc, toast, isTyping, empty } from "../ui.js";

let root;

const maskUrl = (u) => u.length <= 48 ? u : u.slice(0, 40) + "…" + u.slice(-6);

function render() {
  if (isTyping(root)) return;
  const cats = getSite().categories;
  const hooks = getWebhookEndpoints();

  // 追加フォームの種類チェック（選択状態は保持）
  const checked = new Set($$("#wh-cats input:checked", root).map(i => i.value));
  $("#wh-cats", root).innerHTML = cats.map(c =>
    `<label class="check"><input type="checkbox" value="${esc(c.key)}" ${checked.has(c.key) ? "checked" : ""}> ${esc(c.label)}</label>`).join("");

  const box = $("#wh-list", root);
  if (!hooks.length) { box.innerHTML = empty("登録されているWebhookはありません"); return; }
  box.innerHTML = hooks.map((w, i) => {
    const on = w.enabled !== false;
    const sel = Array.isArray(w.categories) ? w.categories : [];
    return `
      <div class="hook ${on ? "" : "off"}" data-i="${i}">
        <div class="top">
          <span class="url">${esc(maskUrl(w.url || ""))}</span>
          <span class="chip ${on ? "on" : "off"}">${on ? "有効" : "無効"}</span>
          <span class="chip">${esc(w.type === "json" ? "汎用JSON" : "Discord")}</span>
          <span class="chip">${esc((w.events || []).map(ev => EVENT_LABELS[ev] || ev).join(" / ") || "なし")}</span>
          <span style="display:flex;gap:6px">
            <button class="btn sm ${on ? "" : "primary"}" data-act="toggle" type="button">${on ? "無効化" : "有効化"}</button>
            <button class="btn sm" data-act="test" type="button">テスト</button>
            <button class="btn sm danger" data-act="del" type="button">削除</button>
          </span>
        </div>
        <div class="cats"><b>種類:</b>${sel.length === 0 ? "すべて" : ""}
          ${cats.map(c => `<label class="check"><input type="checkbox" class="w-cat" value="${esc(c.key)}" ${sel.includes(c.key) ? "checked" : ""}> ${esc(c.label)}</label>`).join("")}
        </div>
      </div>`;
  }).join("");
}

async function save(list) {
  setWebhookEndpoints(list);
  try {
    await setDoc(doc(db, "config", "webhooks"), { endpoints: list, updated_at: new Date().toISOString() });
    toast("Webhook設定を保存しました");
  } catch (err) { console.error(err); toast("保存に失敗しました（管理者権限を確認してください）"); }
  render();
}

async function onClick(e) {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const hook = b.closest(".hook");
  const i = Number(hook.dataset.i);
  const list = getWebhookEndpoints().map(x => ({ ...x }));

  if (b.dataset.act === "toggle") { list[i].enabled = list[i].enabled === false; await save(list); }
  if (b.dataset.act === "del") { list.splice(i, 1); await save(list); }
  if (b.dataset.act === "test") {
    try {
      await fetch(list[i].url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: webhookBody(list[i], "test", { heading: "テスト通知", title: "管理者ページからの送信テストです" }),
      });
      toast("テスト通知を送信しました");
    } catch (err) { console.error(err); toast("テスト送信に失敗しました（URLとCORS設定を確認してください）"); }
  }
}

function onChange(e) {
  if (!e.target.classList.contains("w-cat")) return;
  const i = Number(e.target.closest(".hook").dataset.i);
  const list = getWebhookEndpoints().map(x => ({ ...x }));
  const set = new Set(Array.isArray(list[i].categories) ? list[i].categories : []);
  if (e.target.checked) set.add(e.target.value); else set.delete(e.target.value);
  list[i].categories = [...set];
  save(list);
}

function add() {
  const urlInput = $("#wh-url", root);
  const url = urlInput.value.trim();
  if (!url.startsWith("https://")) { toast("https:// で始まるURLを入力してください"); return; }
  const events = [];
  if ($("#wh-ev-report", root).checked) events.push("report");
  if ($("#wh-ev-log", root).checked) events.push("log");
  if (!events.length) { toast("通知するイベントを1つ以上選んでください"); return; }

  const categories = $$("#wh-cats input:checked", root).map(i => i.value);
  const list = getWebhookEndpoints().map(x => ({ ...x }));
  list.push({ url, type: $("#wh-type", root).value, events, categories, enabled: true });
  $$("#wh-cats input:checked", root).forEach(i => { i.checked = false; });
  urlInput.value = "";
  save(list);
}

export default {
  keys: ["site", "webhooks"],
  mount(el) {
    root = el;
    root.innerHTML = `
      <div class="panel">
        <div class="panel-head"><h3>通知Webhook</h3></div>
        <p class="panel-note">新しい報告やログ添付を、DiscordのWebhook URLなどに通知します。</p>
        <div class="panel-body flush" id="wh-list"></div>
        <div class="add-form hook">
          <input type="text" id="wh-url" placeholder="https://discord.com/api/webhooks/...">
          <select id="wh-type"><option value="discord">Discord</option><option value="json">汎用JSON</option></select>
          <label class="check"><input type="checkbox" id="wh-ev-report" checked> 新規報告</label>
          <label class="check"><input type="checkbox" id="wh-ev-log" checked> ログ添付</label>
          <button class="btn primary" id="wh-add" type="button">追加</button>
        </div>
        <div class="panel-body" style="padding-top:0">
          <div class="cats" style="display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;color:var(--text-dim)"><b>送る種類（未選択ならすべて）:</b><span id="wh-cats" style="display:contents"></span></div>
          <p class="panel-note" style="padding:10px 0 0">Webhook URLはサイト訪問者からも読み取れる場所に保存されます。悪用された場合はDiscord側でURLを再発行してください。</p>
        </div>
      </div>`;
    $("#wh-add", root).addEventListener("click", add);
    root.addEventListener("click", onClick);
    root.addEventListener("change", onChange);
    render();
  },
  render,
};
