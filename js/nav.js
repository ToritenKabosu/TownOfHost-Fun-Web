// ヘッダーはここで一括管理。各ページは <header id="site-header"></header> を置くだけ
// サイト内のページ。path を null にすると灰色で押せなくなる（公開前のページ用）
window.SITE_NAV = [
  { key: "nav.home", path: "/" },
  { key: "nav.download", path: "/download" },
  { key: "nav.wiki", path: "/wiki" },
  { key: "nav.support", path: "/support" },
  { key: "nav.terms", path: "/terms-of-use" },
  { key: "nav.privacy", path: "/privacy-policy" },
  { key: "nav.admin", path: "/admin", id: "nav-admin" },
];

// 外へ出ていくリンク。右端にまとめる
window.SITE_NAV_EXTERNAL = [
  { label: "GitHub", url: "https://github.com/ToritenKabosu/TownOfHost-Fun", id: "link-github" },
  { label: "X", url: "https://x.com/TownOfHost_Fun", id: "link-twitter" },
];

// URLごとの右上の表示
window.SITE_BADGES = {
  "/": "",
  "/support": "Support",
  "/download": "Download",
  "/wiki": "Wiki",
  "/admin": "Admin",
  "/technical-limits": "Docs",
  "/role-porting": "Docs",
  "/terms-of-use": "Docs",
  "/privacy-policy": "Docs",
};

(function () {
  const host = document.getElementById("site-header");
  if (!host) return;

  const here = location.pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
  const badge = host.dataset.badge ?? window.SITE_BADGES[here] ?? "";

  const esc = (v) => String(v).replace(/[&<>"]/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const tr = window.t || ((k) => k);
  const label = (item) => item.key ? tr(item.key) : item.label;

  const inner = window.SITE_NAV.map(item => {
    const id = item.id ? ` id="${item.id}"` : "";
    if (!item.path) {
      return `<span class="nav-btn is-disabled"${id} aria-disabled="true">${esc(label(item))}</span>`;
    }
    const current = item.path === here ? ' aria-current="page" class="nav-btn is-current"' : ' class="nav-btn"';
    return `<a${current}${id} href="${esc(item.path)}">${esc(label(item))}</a>`;
  }).join("\n      ");



  const outer = window.SITE_NAV_EXTERNAL.map(item => {
    const id = item.id ? ` id="${item.id}"` : "";
    return `<a class="nav-btn"${id} href="${esc(item.url)}" target="_blank" rel="noopener">${esc(item.label)}</a>`;
  }).join("\n      ");

  host.className = "top-nav";
  host.innerHTML = `
    <div class="brand">
      <a class="brand-home" href="/" aria-label="ホームへ">
        <img class="brand-icon" src="/assets/tohf-icon.png" alt="" width="140" height="140">
        <span class="brand-mark"><img class="brand-logo" src="/assets/tohf-logo.png" alt="TownOfHost-Fun" width="700" height="120"></span>
      </a>
      <span id="site-name" class="visually-hidden">TownOfHost-Fun</span>
      ${badge ? `<span class="badge" id="site-badge">${esc(badge)}</span>` : ""}
    </div>
    <nav class="nav-links" id="nav-links">
      ${inner}
      <span class="nav-sep" aria-hidden="true"></span>
      ${outer}
    </nav>
    <div class="nav-search">
      <input type="search" id="site-search" placeholder="${esc(tr("nav.search"))}" autocomplete="off" aria-label="${esc(tr("nav.search"))}">
      <div id="site-search-result" class="nav-search-result" hidden></div>
    </div>`;

  // 検索の中身は別ファイル。ページ側に書き足さなくて済むようにここから読む
  const s = document.createElement("script");
  s.src = "/js/search.js";
  s.defer = true;
  document.head.appendChild(s);
})();
