// 管理画面で使う小さな道具
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function icon(d) {
  return `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
}
export const ICONS = {
  search: `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  plus: `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`,
  close: `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
};

let toastTimer;
export function toast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

export function fmtDateTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" });
}

// 「100千文字」とか出ちゃうので桁で単位を変える
export function formatChars(count) {
  if (count >= 10000) return `${(count / 10000).toFixed(1)}万文字`;
  if (count >= 1000) return `${(count / 1000).toFixed(1)}千文字`;
  return `${count}文字`;
}

export const skeleton = (n = 3) => Array.from({ length: n }, () => `<div class="skel"></div>`).join("");
export const empty = (msg) => `<div class="empty">${esc(msg)}</div>`;

// confirm() の代わり。見た目を揃えるための自前ダイアログ
export function confirmBox(message, { ok = "OK", danger = false } = {}) {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "overlay center";
    wrap.innerHTML = `
      <div class="dialog" role="alertdialog" aria-modal="true">
        <p>${esc(message)}</p>
        <div class="acts">
          <button class="btn" data-v="0" type="button">キャンセル</button>
          <button class="btn ${danger ? "danger solid" : "primary"}" data-v="1" type="button">${esc(ok)}</button>
        </div>
      </div>`;
    const done = (v) => { document.removeEventListener("keydown", onKey); wrap.remove(); resolve(v); };
    const onKey = (e) => { if (e.key === "Escape") done(false); };
    wrap.addEventListener("click", (e) => {
      if (e.target === wrap) done(false);
      const b = e.target.closest("[data-v]");
      if (b) done(b.dataset.v === "1");
    });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(wrap);
    wrap.querySelector("[data-v='1']").focus();
  });
}

// 入力中は再描画しない（打っている文字が消えるのを防ぐ）
export function isTyping(root) {
  const a = document.activeElement;
  return !!(a && root && root.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
}

// ボタンを押している間だけ無効にして、二重送信を防ぐ
export async function withBusy(btn, fn) {
  if (btn) btn.setAttribute("aria-busy", "true");
  try { return await fn(); }
  finally { if (btn) btn.removeAttribute("aria-busy"); }
}
