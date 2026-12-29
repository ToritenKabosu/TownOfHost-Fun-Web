// フッターもここで一括管理。各ページは <div id="site-footer"></div> を置くだけ
// path を null にすると灰色になってクリックできなくなる
window.SITE_FOOTER = [
  { kicker: "Home", key: "nav.home", path: "/" },
  { kicker: "Download", key: "foot.download", path: "/download" },
  { kicker: "Wiki", key: "foot.wiki", path: "/wiki" },
  { kicker: "Support", key: "foot.support", path: "/support" },
  { kicker: "Privacy Policy", key: "foot.privacy", path: "/privacy-policy" },
  { kicker: "Terms of Use", key: "foot.terms", path: "/terms-of-use" },
  { kicker: "Technical Limits", key: "foot.limits", path: "/technical-limits" },
  { kicker: "Role Porting", key: "foot.porting", path: "/role-porting" },
];

// 帰属表示。GPL-3.0なので「All rights reserved」ではなくライセンス名を出す
window.SITE_CREDIT = {
  title: "TownOfHost-Fun",
  lines: [
    "© 2026 ToritenKabosu. Licensed under GPL-3.0.",
    "An unofficial mod forked from TownOfHost / TownOfHost-K.",
    "Among Us is a trademark of Innersloth LLC.",
    "This site and mod are not affiliated with Innersloth LLC.",
  ],
};

(function () {
  const host = document.getElementById("site-footer");
  if (!host) return;

  const esc = (v) => String(v).replace(/[&<>"]/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const tr = window.t || ((k) => k);
  const langList = window.SITE_LANGS || [];

  const items = window.SITE_FOOTER.map(item => {
    const body = `<span class="f-kicker">${esc(item.kicker)}</span>${esc(tr(item.key))}`;
    return item.path
      ? `<a href="${esc(item.path)}">${body}</a>`
      : `<span class="is-disabled">${body}</span>`;
  }).join("\n    ");

  const langs = langList.map(l =>
    `<option value="${esc(l.code)}"${l.code === window.SITE_LANG ? " selected" : ""}>${esc(l.label)}</option>`
  ).join("");

  host.outerHTML = `
  <div class="site-foot">
    <nav class="footer-links">
      ${items}
    </nav>
    <div class="foot-lang">
      <label for="lang-select">${esc(tr("nav.lang"))}</label>
      <select class="lang-select" id="lang-select">${langs}</select>
    </div>
    <footer id="footer-text">
      <p class="credit-title">${esc(window.SITE_CREDIT.title)}</p>
      ${window.SITE_CREDIT.lines.map(l => `<p>${esc(l)}</p>`).join("\n      ")}
    </footer>
  </div>`;
  const langSelect = document.getElementById("lang-select");
  if (langSelect) langSelect.addEventListener("change", () => window.setLang(langSelect.value));
})();
