const WIKIS = {
  "TownOfHost-Fun": { owner: "ToritenKabosu", repo: "TownOfHost-Fun" },
  "TownOfHost-K": { owner: "KYMario", repo: "TownOfHost-K" },
  "TOH-F_English_wiki": { owner: "ToritenKabosu", repo: "TOH-F_English_wiki" },
};

// 表示している言語のWiki。英語ならそちらを既定にする
// TOH-Kには英語版が無いので、Kのページだけは日本語のまま
const DEFAULT_WIKI = window.SITE_LANG === "en" ? "TOH-F_English_wiki" : "TownOfHost-Fun";

function wikiOf(name) {
  return WIKIS[name] || WIKIS[DEFAULT_WIKI];
}

function rawBase(name) {
  const w = wikiOf(name);
  return `https://raw.githubusercontent.com/wiki/${w.owner}/${w.repo}/`;
}

function wikiBase(name) {
  const w = wikiOf(name);
  return `https://github.com/${w.owner}/${w.repo}/wiki/`;
}

const ALERT_LABELS = {
  note: "メモ",
  tip: "ヒント",
  important: "重要",
  warning: "注意",
  caution: "警告",
};

function fileName(page) {
  return encodeURIComponent(page.replace(/ /g, "-"));
}

function rawUrl(page, wiki) {
  return rawBase(wiki) + fileName(page) + ".md";
}

function pageUrl(page, wiki) {
  return wikiBase(wiki) + fileName(page);
}

function sitePageUrl(page, wiki) {
  const q = "/wiki?page=" + encodeURIComponent(page);
  return wiki && wiki !== DEFAULT_WIKI ? q + "&wiki=" + encodeURIComponent(wiki) : q;
}

function escapeText(value) {
  return String(value).replace(/[&<>"]/g, ch =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
}

const GITHUB_WIKI_LINK = /https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/(?:wiki\/)?([^\s)"'<]+)/g;

function internalizeWikiUrls(markdown) {
  return markdown.replace(GITHUB_WIKI_LINK, (whole, owner, repo, page) => {
    const name = Object.keys(WIKIS).find(k => WIKIS[k].owner === owner && WIKIS[k].repo === repo);
    if (!name) return whole;
    let decoded = page;
    try { decoded = decodeURIComponent(page); } catch { }
    return sitePageUrl(decoded, name);
  });
}

// [[...]]はMarkdownじゃなくHTMLのaタグにする
// <details>の中だとMarkdownが効かなくて、リンクが素の文字で出ちゃうので
function expandWikiLinks(markdown, wiki) {
  return markdown.replace(/\[\[([^\]]+)\]\]/g, (_, body) => {
    const [first, second] = body.split("|").map(x => x.trim());
    const href = sitePageUrl(second || first, wiki);
    return `<a href="${href}">${escapeText(first)}</a>`;
  });
}

function dropCrossWikiNotice(markdown) {
  return markdown
    .replace(/^.*TOH-?K.{0,4}Wiki\s*ページ?へ移動します.*$/gm, "")
    .replace(/※\s*TOH-?K.{0,4}Wiki\s*ページ?へ移動します\s*(<br\s*\/?>)?/g, "");
}

function prepare(markdown, wiki) {
  return expandWikiLinks(internalizeWikiUrls(dropCrossWikiNotice(markdown)), wiki);
}

function markExternalLinks(root) {
  root.querySelectorAll("a[href]").forEach(a => {
    const href = a.getAttribute("href");
    if (!href || href.startsWith("#")) return;
    if (href.startsWith("/")) return;
    a.target = "_blank";
    a.rel = "noopener";
  });
}

function fixImages(root) {
  root.querySelectorAll("img[src]").forEach(img => {
    const src = img.getAttribute("src");
    if (!src || /^(https?:)?\/\//.test(src) || src.startsWith("data:")) return;
    img.src = rawBase(root.dataset.wikiName) + src.replace(/^\.?\//, "");
    img.loading = "lazy";
  });
}

function applyAlerts(root) {
  root.querySelectorAll("blockquote").forEach(quote => {
    const head = quote.firstElementChild;
    if (!head) return;

    const found = head.textContent.match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i);
    if (!found) return;

    const type = found[1].toLowerCase();
    head.innerHTML = head.innerHTML.replace(/^\s*\[!\w+\]\s*(<br\s*\/?>)?/i, "");
    if (!head.textContent.trim() && head.children.length === 0) head.remove();

    quote.classList.add("wiki-alert", "wiki-alert-" + type);

    const title = document.createElement("p");
    title.className = "wiki-alert-title";
    title.textContent = ALERT_LABELS[type];
    quote.prepend(title);
  });
}

async function renderWiki(el) {
  // 英語のときは英語版のページ名を優先する。無ければ日本語版に戻る
  const useEn = window.SITE_LANG === "en" && el.dataset.wikiPageEn;
  let page = useEn ? el.dataset.wikiPageEn : el.dataset.wikiPage;
  if (!page) return;
  let wiki = el.dataset.wikiName || (useEn ? "TOH-F_English_wiki" : DEFAULT_WIKI);

  el.innerHTML = `<p class="doc-note">読み込み中...</p>`;

  try {
    let usedWiki = wiki;
    let res = await fetch(rawUrl(page, wiki), { cache: "no-cache" });

    // 英語版がまだ用意されていないページは日本語版で見せる
    const fallbackPage = el.dataset.wikiPageJa;
    if (!res.ok && fallbackPage) {
      usedWiki = "TownOfHost-Fun";
      res = await fetch(rawUrl(fallbackPage, usedWiki), { cache: "no-cache" });
      page = fallbackPage;
    }
    if (!res.ok) throw new Error("HTTP " + res.status);

    wiki = usedWiki;
    const markdown = await res.text();
    const html = marked.parse(prepare(markdown, wiki), { gfm: true, breaks: false });

    el.innerHTML = DOMPurify.sanitize(html, { ADD_ATTR: ["target"] });
    applyAlerts(el);
    fixImages(el);
    markExternalLinks(el);

    const source = document.createElement("p");
    source.className = "doc-note wiki-source";
    source.innerHTML =
      `この内容は <a href="${pageUrl(page, wiki)}" target="_blank" rel="noopener">${escapeText(wikiOf(wiki).repo)} の Wiki</a> から読み込んでいます。`;
    el.appendChild(source);
  } catch (err) {
    console.error("Wikiの読み込みに失敗しました", err);
    el.innerHTML =
      `<p>内容を読み込めませんでした。` +
      `<a href="${pageUrl(page, wiki)}" target="_blank" rel="noopener">GitHub Wiki</a>` +
      `で直接ご覧ください。</p>`;
  }
}

// GitHubにWikiのページ一覧を取るAPIが無いので、_Sidebar.mdを目次として使ってる
// Kのページを見てるときも目次はF固定。Kのに変わると迷子になっちゃうので
async function renderSidebar(el, current, wiki, currentWiki) {
  try {
    const res = await fetch(rawUrl("_Sidebar", wiki), { cache: "no-cache" });
    if (!res.ok) throw new Error("HTTP " + res.status);

    let markdown = await res.text();
    markdown = markdown.replace(/<!--\s*site:[^>]*-->/g, "");

    const html = marked.parse(prepare(markdown, wiki), { gfm: true, breaks: true });
    el.innerHTML = DOMPurify.sanitize(html, { ADD_ATTR: ["target", "open"] });
    markExternalLinks(el);

    const here = sitePageUrl(current, currentWiki ?? wiki);
    el.querySelectorAll("a[href]").forEach(a => {
      if (a.getAttribute("href") !== here) return;
      a.classList.add("is-current");
      for (let p = a.parentElement; p && p !== el; p = p.parentElement) {
        if (p.tagName === "DETAILS") p.open = true;
      }
    });
  } catch (err) {
    console.error("目次を読み込めませんでした", err);
    el.innerHTML = `<p class="doc-note">目次を読み込めませんでした。</p>`;
  }
}

// 目次に出ているページ名から、その場で絞り込めるようにする
// 通信はしない。読み込み済みのリンクを拾うだけ
function setupSearch(sidebar) {
  const box = document.getElementById("wiki-search");
  const result = document.getElementById("wiki-search-result");
  if (!box || !result) return;

  const pages = [];
  const seen = new Set();
  sidebar.querySelectorAll('a[href^="/wiki?page="]').forEach(a => {
    const name = a.textContent.trim();
    if (!name || seen.has(a.getAttribute("href"))) return;
    seen.add(a.getAttribute("href"));
    pages.push({ name, href: a.getAttribute("href"), key: name.toLowerCase() });
  });

  const show = () => {
    const q = box.value.trim().toLowerCase();
    if (!q) {
      result.hidden = true;
      sidebar.hidden = false;
      return;
    }

    const hits = pages.filter(p => p.key.includes(q)).slice(0, 40);
    sidebar.hidden = true;
    result.hidden = false;
    result.innerHTML = hits.length === 0
      ? '<p class="doc-note">見つかりませんでした</p>'
      : hits.map(p => `<a href="${p.href}">${escapeText(p.name)}</a>`).join("");
  };

  box.addEventListener("input", show);
  box.addEventListener("search", show);
  box.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    box.value = "";
    show();
  });
}

const browserContent = document.getElementById("wiki-content");
const browserSidebar = document.getElementById("wiki-sidebar");

if (browserContent && browserSidebar) {
  const params = new URLSearchParams(location.search);
  const page = params.get("page") || "Home";
  const wiki = WIKIS[params.get("wiki")] ? params.get("wiki") : DEFAULT_WIKI;
  document.title = `${page} | ${wikiOf(wiki).repo} Wiki`;

  const githubLink = document.getElementById("wiki-github");
  if (githubLink) githubLink.href = pageUrl(page, wiki);

  browserContent.dataset.wikiPage = page;
  browserContent.dataset.wikiName = wiki;
  renderWiki(browserContent);

  renderSidebar(browserSidebar, page, DEFAULT_WIKI, wiki).then(() => setupSearch(browserSidebar));
} else {
  document.querySelectorAll("[data-wiki-page]").forEach(renderWiki);
}
