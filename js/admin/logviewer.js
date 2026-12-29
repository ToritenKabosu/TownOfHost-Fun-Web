import { doc, getDoc, getDocs, collection, query, where } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "../shared/firebase.js";
import { store } from "./store.js";
import { esc, toast, formatChars } from "./ui.js";

const PREVIEW_CHARS = 200000;

function safePart(text, max = 40) {
  return String(text || "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").replace(/\s+/g, "_").trim().slice(0, max);
}
function stamp(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}
function buildFileName(data, id, report) {
  const raw = data.filename || `log_${id}.txt`;
  const m = raw.match(/^(.*)(\.(?:log|txt))$/i);
  const stem = m ? m[1] : raw;
  const ext = m ? m[2].toLowerCase() : ".txt";
  const parts = [];
  if (report && report.title) parts.push(safePart(report.title));
  parts.push(safePart(stem));
  const s = stamp(data.created_at);
  if (s) parts.push(s);
  return parts.filter(Boolean).join("_") + ext;
}

async function loadParts(groupId) {
  const snap = await getDocs(query(collection(db, "logs"), where("group", "==", groupId)));
  return snap.docs
    .map(d => ({ part: Number(d.data().part) || 1, text: d.data().text || "" }))
    .sort((a, b) => a.part - b.part)
    .map(p => p.text).join("");
}

export async function openLog(logId) {
  const wrap = document.createElement("div");
  wrap.className = "overlay center";
  wrap.innerHTML = `
    <div class="logview" role="dialog" aria-modal="true">
      <div class="logview-head">
        <span class="t">読み込み中…</span>
        <span style="display:flex;gap:8px;flex:none">
          <button class="btn sm" data-a="dl" type="button">ファイルで保存</button>
          <button class="btn sm" data-a="x" type="button">閉じる</button>
        </span>
      </div>
      <pre></pre>
    </div>`;
  const title = wrap.querySelector(".t");
  const body = wrap.querySelector("pre");
  let current = { name: "log.txt", text: "" };

  const close = () => { document.removeEventListener("keydown", onKey); wrap.remove(); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  wrap.addEventListener("click", (e) => {
    if (e.target === wrap || e.target.closest("[data-a='x']")) close();
    if (e.target.closest("[data-a='dl']")) {
      if (!current.text) { toast("保存できるログがありません"); return; }
      const url = URL.createObjectURL(new Blob([current.text], { type: "text/plain;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url; a.download = current.name; a.click();
      URL.revokeObjectURL(url);
    }
  });
  document.body.appendChild(wrap);

  try {
    const snap = await getDoc(doc(db, "logs", logId));
    if (!snap.exists()) { title.textContent = "ログが見つかりません"; return; }
    const d = snap.data();
    let text = d.text || "";
    if ((Number(d.total) || 1) > 1) text = await loadParts(logId);

    const report = store.contacts.find(c => c.log_doc === logId);
    current = { name: buildFileName(d, logId, report), text };
    const when = d.created_at ? new Date(d.created_at).toLocaleString("ja-JP") : "";
    title.textContent = `${current.name}（${formatChars(text.length)} / ${when}）`;

    const shown = text.length > PREVIEW_CHARS
      ? text.slice(0, PREVIEW_CHARS) + "\n\n────────\n（長いため以降は省略しています。全文はダウンロードしてご覧ください）"
      : text;
    body.innerHTML = shown.split("\n").map(l => `<span class="ln">${esc(l) || "&nbsp;"}</span>`).join("");
  } catch (err) {
    console.error(err);
    title.textContent = "読み込みに失敗しました";
  }
}
