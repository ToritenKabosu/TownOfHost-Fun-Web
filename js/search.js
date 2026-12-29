// ヘッダーの検索。役職名でもページ名でも引ける
// Wikiの _Sidebar.md からページ名を拾うだけなので、サイト側には何も持たない
(function () {
  const box = document.getElementById("site-search");
  const panel = document.getElementById("site-search-result");
  if (!box || !panel) return;

  const REPO = window.SITE_LANG === "en" ? "TOH-F_English_wiki" : "TownOfHost-Fun";
  const RAW = `https://raw.githubusercontent.com/wiki/ToritenKabosu/${REPO}/_Sidebar.md`;
  const CACHE_KEY = "wiki-pages-" + (window.SITE_LANG || "ja");

  // サイト内のページも一緒に引けるようにしておく
  const SITE_PAGES = [
    { name: window.t("foot.support"), href: "/support" },
    { name: window.t("foot.privacy"), href: "/privacy-policy" },
    { name: window.t("foot.limits"), href: "/technical-limits" },
    { name: window.t("foot.porting"), href: "/role-porting" },
    { name: "Wiki", href: "/wiki" },
  ];

  let pages = null;

  const esc = (v) => String(v).replace(/[&<>"]/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function parse(markdown) {
    const found = [];
    const seen = new Set();

    // [[ページ名]] と [[表示名|ページ名]]
    markdown.replace(/\[\[([^\]]+)\]\]/g, (_, body) => {
      const [first, second] = body.split("|").map(x => x.trim());
      const page = second || first;
      if (seen.has(page)) return "";
      seen.add(page);
      found.push({ name: first, href: "/wiki?page=" + encodeURIComponent(page) });
      return "";
    });

    // TOH-KのWikiへ直接張られているもの
    markdown.replace(/https?:\/\/github\.com\/KYMario\/TownOfHost-K\/wiki\/([^\s)"'<]+)/g, (_, page) => {
      let name = page;
      try { name = decodeURIComponent(page); } catch { }
      if (seen.has(name)) return "";
      seen.add(name);
      found.push({ name, href: "/wiki?page=" + encodeURIComponent(name) + "&wiki=TownOfHost-K" });
      return "";
    });

    return found;
  }

  async function load() {
    if (pages) return pages;

    try {
      const cached = sessionStorage.getItem(CACHE_KEY);
      if (cached) {
        pages = JSON.parse(cached);
        return pages;
      }
    } catch { }

    try {
      const res = await fetch(RAW, { cache: "no-cache" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      pages = SITE_PAGES.concat(parse(await res.text()));
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(pages)); } catch { }
    } catch (err) {
      console.error("ページ一覧を読み込めませんでした", err);
      pages = SITE_PAGES.slice();
    }
    return pages;
  }

  function render(hits, query) {
    if (!query) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    panel.innerHTML = hits.length === 0
      ? '<p class="doc-note">見つかりませんでした</p>'
      : hits.map(p => `<a href="${esc(p.href)}">${esc(p.name)}</a>`).join("");
  }

  async function show() {
    const q = box.value.trim().toLowerCase();
    if (!q) {
      render([], "");
      return;
    }
    const list = await load();
    // 前方一致を先に出す
    const head = [], rest = [];
    for (const p of list) {
      const key = p.name.toLowerCase();
      if (key.startsWith(q)) head.push(p);
      else if (key.includes(q)) rest.push(p);
    }
    render(head.concat(rest).slice(0, 12), q);
  }

  box.addEventListener("input", show);
  box.addEventListener("focus", load);
  box.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      box.value = "";
      render([], "");
      box.blur();
      return;
    }
    if (e.key !== "Enter") return;
    const first = panel.querySelector("a");
    if (first) location.href = first.getAttribute("href");
  });

  document.addEventListener("click", (e) => {
    if (!panel.hidden && !e.target.closest(".nav-search")) panel.hidden = true;
  });
})();
