import {
  collection, doc, onSnapshot, updateDoc, setDoc, addDoc, runTransaction, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {
  db,
  getSite, onSite, categoryNeedsVersion, categoryHint, categoryLabel, applySiteChrome, setupTheme, t, splitLogByMatch,
  ensureAnonymousAuth, rateLimitKey, isAdminUser,
  toast, escapeHtml, escapeAttr, fireWebhooks
} from "./common.js";

setupTheme();

let isAdmin = false;
ensureAnonymousAuth()
  .then(async (user) => {
    isAdmin = await isAdminUser(user?.uid);
    if (isAdmin) {
      const note = document.getElementById("rate-note");
      if (note) note.style.display = "none";
    }
  })
  .catch(err => console.error("匿名ログインに失敗しました", err));

const urlParams = new URLSearchParams(location.search);
const paramContact = (urlParams.get("contact") || "").slice(0, 60);
const paramTitle = (urlParams.get("title") || "").slice(0, 120);
const paramContent = (urlParams.get("content") || "").slice(0, 2000);
const paramCategory = (urlParams.get("cat") || "").slice(0, 20);
const paramFriendCode = (urlParams.get("fc") || "").slice(0, 40);
const paramPlatform = (urlParams.get("pf") || "").slice(0, 30);
const paramAuVersion = (urlParams.get("av") || "").slice(0, 30);

const paramLogDoc = (urlParams.get("logdoc") || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60);
let pendingVersionParam = urlParams.get("v") || "";

const bannerEl = document.getElementById("site-banner");
const categorySelect = document.getElementById("report-category");

let knownVersions = [];

function syncVersionField() {
  const sel = document.getElementById("report-version");
  const label = document.getElementById("label-version");
  if (!sel || !categorySelect) return;

  const need = categoryNeedsVersion(categorySelect.value);
  sel.disabled = !need;
  if (label && label.parentElement) label.parentElement.classList.toggle("field-disabled", !need);

  if (!need) {
    sel.innerHTML = `<option value="">${escapeHtml(t("version_not_needed"))}</option>`;
  } else {
    const keep = sel.dataset.lastValue || "";
    sel.innerHTML =
      knownVersions.map(v => `<option value="${escapeAttr(v)}">v${escapeHtml(v)}</option>`).join("") +
      `<option value="">${escapeHtml(t("version_unknown"))}</option>`;
    if (keep && knownVersions.includes(keep)) sel.value = keep;
  }

  const contentInput = document.getElementById("report-content");
  if (contentInput) {
    contentInput.placeholder = categoryHint(categorySelect.value) || t("placeholder_detail");
  }
}

if (categorySelect) categorySelect.addEventListener("change", syncVersionField);

// 種類はドロップダウンではなくボタンで選ぶ
// 値の置き場としてselectは残してあるので、選んだらそこに書いてchangeを飛ばす
const categoryChoices = document.getElementById("category-choices");

function renderCategoryChoices(categories) {
  if (!categoryChoices) return;

  categoryChoices.innerHTML = categories.map(c => {
    const on = c.key === categorySelect.value;
    return `<button type="button" class="choice${on ? " is-on" : ""}" role="radio"
      aria-checked="${on}" data-key="${escapeAttr(c.key)}">${escapeHtml(categoryLabel(c.key))}</button>`;
  }).join("");

  categoryChoices.querySelectorAll(".choice").forEach(btn => {
    btn.addEventListener("click", () => {
      categorySelect.value = btn.dataset.key;
      categorySelect.dispatchEvent(new Event("change"));
      renderCategoryChoices(categories);
    });
  });
}

const versionSelectEl = document.getElementById("report-version");
if (versionSelectEl) {
  versionSelectEl.addEventListener("change", () => {
    if (!versionSelectEl.disabled) versionSelectEl.dataset.lastValue = versionSelectEl.value;
  });
}

function applySiteToPage(site) {
  applySiteChrome();

  if (bannerEl) {
    bannerEl.textContent = site.banner || "";
    bannerEl.style.display = site.banner ? "block" : "none";
  }

  const setText = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
  const setPlaceholder = (id, value) => { const el = document.getElementById(id); if (el) el.placeholder = value; };

  setText("releases-heading", t("releases_heading"));
  setText("releases-sub", t("releases_sub"));
  setText("report-heading", t("report_heading"));
  setText("report-sub", t("report_sub"));
  setText("label-title", t("label_title"));
  setText("label-category", t("label_category"));
  setText("label-version", t("label_version"));
  setText("label-detail", t("label_detail"));
  const attachNote = document.getElementById("attach-note");
  if (attachNote) {
    attachNote.textContent = t("attach_note");
    attachNote.style.display = t("attach_note") ? "block" : "none";
  }
  setText("label-log", t("label_log"));
  setText("upload-hint", t("upload_hint"));
  setText("label-image", t("label_image"));
  setText("image-hint", t("image_hint"));
  setText("log-note", t("log_note"));
  setText("rate-note", t("rate_note"));
  setText("submit-btn", t("submit_label"));
  setText("done-heading", t("done_heading"));
  setText("done-body", t("done_body"));
  setText("done-again", t("done_again"));
  setText("nav-report", t("nav_report"));
  setText("nav-admin", t("nav_admin"));
  setText("footer-text", t("footer"));
  setPlaceholder("report-title", t("placeholder_title"));
  setPlaceholder("report-log", t("paste_hint"));

  const notice = document.getElementById("report-notice");
  if (notice) {
    const body = t("report_notice");
    const link = site.ticket_url
      ? ` <a href="${escapeAttr(site.ticket_url)}" target="_blank" rel="noopener">${escapeHtml(t("ticket_label"))}</a>`
      : "";
    notice.innerHTML = body ? escapeHtml(body) + link : link;
    notice.style.display = (body || link) ? "block" : "none";
  }

  if (categorySelect) {
    const current = categorySelect.value;
    categorySelect.innerHTML = site.categories
      .map(c => `<option value="${escapeAttr(c.key)}">${escapeHtml(categoryLabel(c.key))}</option>`).join("");
    const wanted = current || paramCategory;
    if (wanted && site.categories.some(c => c.key === wanted)) categorySelect.value = wanted;
    renderCategoryChoices(site.categories);
  }
  syncVersionField();
}

const reportVersionSelect = document.getElementById("report-version");
onSnapshot(collection(db, "mod_versions"), (snap) => {
  knownVersions = snap.docs.map(d => d.id).sort().reverse();

  if (pendingVersionParam) {
    if (knownVersions.includes(pendingVersionParam)) reportVersionSelect.dataset.lastValue = pendingVersionParam;
    pendingVersionParam = "";
  }
  syncVersionField();
});

const releasesList = document.getElementById("releases-list");

async function loadReleases() {
  if (!releasesList) return;
  const site = getSite();
  releasesList.innerHTML = `<div class="empty-state">読み込み中...</div>`;
  try {
    const res = await fetch(`https://api.github.com/repos/${site.github_owner}/${site.github_repo}/releases?per_page=10`);
    if (!res.ok) throw new Error(`GitHub API status ${res.status}`);
    const releases = await res.json();
    if (!Array.isArray(releases) || releases.length === 0) {
      releasesList.innerHTML = `<div class="empty-state">リリースがまだありません</div>`;
      return;
    }
    releasesList.innerHTML = releases.map(r => `
      <div class="release-card">
        <div>
          <div class="tag">${escapeHtml(r.tag_name || r.name || "unknown")}</div>
          <div class="date">${r.published_at ? new Date(r.published_at).toLocaleString("ja-JP") : ""}</div>
        </div>
        <a class="btn secondary" href="${escapeAttr(r.html_url)}" target="_blank" rel="noopener">詳細を見る</a>
      </div>
    `).join("");
  } catch (e) {
    console.error(e);

    releasesList.innerHTML = `
      <div class="empty-state">
        リリース情報を取得できませんでした。<br>
        <a href="${escapeAttr(site.links.github)}/releases" target="_blank" rel="noopener">GitHubで直接確認する →</a>
      </div>`;
  }
}
document.getElementById("reload-releases")?.addEventListener("click", loadReleases);
loadReleases();

const uploadZone = document.getElementById("upload-zone");
const fileInput = document.getElementById("report-file");
const fileNameEl = document.getElementById("file-name");
let selectedFile = null;

uploadZone.addEventListener("click", () => fileInput.click());
uploadZone.addEventListener("dragover", (e) => { e.preventDefault(); uploadZone.classList.add("dragover"); });
uploadZone.addEventListener("dragleave", () => uploadZone.classList.remove("dragover"));
uploadZone.addEventListener("drop", (e) => {
  e.preventDefault();
  uploadZone.classList.remove("dragover");
  if (e.dataTransfer.files.length) setFiles(e.dataTransfer.files);
});
fileInput.addEventListener("change", () => {
  if (fileInput.files.length) setFiles(fileInput.files);
});

const MAX_IMAGE_BYTES = 8 * 1000 * 1000;
const MAX_IMAGES = 4;

const imageZone = document.getElementById("image-zone");
const imageInput = document.getElementById("report-image");
const imageNameEl = document.getElementById("image-name");
let selectedImages = [];

imageZone.addEventListener("click", () => imageInput.click());
imageZone.addEventListener("dragover", (e) => { e.preventDefault(); imageZone.classList.add("dragover"); });
imageZone.addEventListener("dragleave", () => imageZone.classList.remove("dragover"));
imageZone.addEventListener("drop", (e) => {
  e.preventDefault();
  imageZone.classList.remove("dragover");
  if (e.dataTransfer.files.length) setImages(e.dataTransfer.files);
});
imageInput.addEventListener("change", () => {
  if (imageInput.files.length) setImages(imageInput.files);
});

let imageUrls = [];

function setImages(fileList) {
  const files = [...fileList];
  if (files.some(f => !f.type.startsWith("image/"))) {
    toast(t("msg_image_bad_type"));
    return;
  }
  if (files.some(f => f.size > MAX_IMAGE_BYTES)) {
    toast(t("msg_image_big"));
    return;
  }

  const added = files.filter(f =>
    !selectedImages.some(cur => cur.name === f.name && cur.size === f.size));
  if (selectedImages.length + added.length > MAX_IMAGES) {
    toast(t("msg_image_many"));
    return;
  }

  selectedImages = selectedImages.concat(added);
  renderImages();

  imageInput.value = "";
}

function removeImage(index) {
  selectedImages.splice(index, 1);
  renderImages();
}

function renderImages() {
  imageUrls.forEach(url => URL.revokeObjectURL(url));
  imageUrls = [];
  imageNameEl.innerHTML = "";
  if (selectedImages.length === 0) return;

  const list = document.createElement("div");
  list.className = "image-previews";

  selectedImages.forEach((file, index) => {
    const url = URL.createObjectURL(file);
    imageUrls.push(url);

    const item = document.createElement("div");
    item.className = "image-preview";

    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";

    const img = document.createElement("img");
    img.src = url;
    img.alt = file.name;
    link.appendChild(img);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "image-remove";
    remove.textContent = "×";
    remove.title = "取り消す";
    remove.addEventListener("click", () => removeImage(index));

    const caption = document.createElement("span");
    caption.className = "image-caption";
    caption.textContent = `${file.name}（${Math.round(file.size / 1024)}KB）`;

    item.append(link, remove, caption);
    list.appendChild(item);
  });

  imageNameEl.appendChild(list);
}

function clearImages() {
  selectedImages = [];
  renderImages();
  imageInput.value = "";
}

// Firestoreは1ドキュメント約1MBまで。日本語は1文字3バイトなので文字数じゃなくバイト数で見てる
const MAX_LOG_BYTES = 800000;
const textEncoder = new TextEncoder();

function byteLength(text) {
  return textEncoder.encode(text).length;
}

function trimToBytes(text) {
  if (byteLength(text) <= MAX_LOG_BYTES) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (byteLength(text.slice(mid)) <= MAX_LOG_BYTES) hi = mid; else lo = mid + 1;
  }
  const cut = text.slice(lo);
  const nl = cut.indexOf("\n");
  return nl >= 0 ? cut.slice(nl + 1) : cut;
}

function sizeLabel(text) {
  const kb = byteLength(text) / 1024;
  return kb >= 1024 ? (kb / 1024).toFixed(1) + "MB" : Math.round(kb) + "KB";
}

// 何分割しても合計はここまで。1件で無料枠(1GiB)を食い潰されると困るので～
const MAX_LOG_TOTAL_BYTES = 3000000;

const MAX_LOG_PARTS = 6;

function splitLongLine(line) {
  const out = [];
  let rest = line;
  while (byteLength(rest) > MAX_LOG_BYTES) {
    let lo = 1, hi = rest.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (byteLength(rest.slice(0, mid)) <= MAX_LOG_BYTES) lo = mid; else hi = mid - 1;
    }
    out.push(rest.slice(0, lo));
    rest = rest.slice(lo);
  }
  out.push(rest);
  return out;
}

function splitIntoChunks(text) {
  if (byteLength(text) <= MAX_LOG_BYTES) return [text];

  const chunks = [];
  let buf = "";
  let bufBytes = 0;

  const push = (piece) => {
    const size = byteLength(piece);
    if (bufBytes + size > MAX_LOG_BYTES && buf !== "") {
      chunks.push(buf);
      buf = "";
      bufBytes = 0;
    }
    buf += piece;
    bufBytes += size;
  };

  const lines = text.split("\n");
  lines.forEach((line, i) => {
    const withBreak = i === lines.length - 1 ? line : line + "\n";
    if (byteLength(withBreak) > MAX_LOG_BYTES) splitLongLine(withBreak).forEach(push);
    else push(withBreak);
  });

  if (buf !== "") chunks.push(buf);
  return chunks;
}
let selectedLogText = "";
let selectedLogName = "";
let logSegments = [];

const segmentSelect = document.getElementById("log-segment");
const pasteArea = document.getElementById("report-log");

segmentSelect.addEventListener("change", () => {
  const seg = logSegments[Number(segmentSelect.value)];
  if (seg) selectedLogText = seg.text;
});

const ALLOWED_LOG_INPUT = [
  "insertFromPaste", "insertFromPasteAsQuotation", "insertFromDrop", "insertReplacementText",
];
pasteArea.addEventListener("beforeinput", (e) => {
  if (!e.inputType) return;
  if (e.inputType.startsWith("delete")) return;
  if (ALLOWED_LOG_INPUT.includes(e.inputType)) return;
  e.preventDefault();
});

pasteArea.addEventListener("change", () => {
  const text = pasteArea.value.trim();
  if (!text) { selectedLogText = ""; fileNameEl.textContent = ""; segmentSelect.style.display = "none"; return; }
  if (selectedFile) return;
  prepareLogText(text, "貼り付けたログ");
});

async function setFiles(fileList) {
  const files = [...fileList].filter(f => {
    const name = f.name.toLowerCase();
    return name.endsWith(".txt") || name.endsWith(".log");
  });

  if (files.length === 0) {
    toast(t("msg_log_bad_type"));
    return;
  }

  const parts = [];
  for (const file of files) {
    try {
      const text = await file.text();
      parts.push(files.length === 1 ? text : `===== ${file.name} =====\n${text}`);
    } catch (err) {
      console.error(err);
      toast(`${file.name} を読み込めませんでした`);
      return;
    }
  }

  if (files.length === 1) {
    selectedLogName = files[0].name;
  } else {

    const first = files[0].name;
    const dot = first.lastIndexOf(".");
    const stem = dot > 0 ? first.slice(0, dot) : first;
    const ext = dot > 0 ? first.slice(dot) : ".log";
    selectedLogName = `${stem}_ほか${files.length - 1}件${ext}`;
  }
  selectedFile = files[0];

  const caption = files.length === 1
    ? `選択中: ${files[0].name}`
    : `選択中: ${files.length}件のファイル`;

  prepareLogText(parts.join("\n\n"), caption);
}

function prepareLogText(text, caption) {
  logSegments = [];
  segmentSelect.style.display = "none";

  if (byteLength(text) <= MAX_LOG_TOTAL_BYTES) {
    selectedLogText = text;
    fileNameEl.textContent = `${caption}（${sizeLabel(text)}）`;
    return;
  }

  const segments = splitLogByMatch(text);
  if (segments.length === 0) {

    selectedLogText = "";
    fileNameEl.innerHTML = `<span style="color:var(--red);">${escapeHtml(t("msg_log_no_split"))}` +
      `（${sizeLabel(text)}）</span>`;
    return;
  }

  logSegments = segments;

  const ordered = segments.map((seg, i) => ({ seg, i })).reverse();
  segmentSelect.innerHTML = ordered.map(({ seg, i }) => {
    const note = byteLength(seg.text) > MAX_LOG_TOTAL_BYTES ? "  ※大きすぎます" : "";
    return `<option value="${i}">${escapeHtml(seg.label)}（${sizeLabel(seg.text)}）${escapeHtml(note)}</option>`;
  }).join("");

  const fit = ordered.find(({ seg }) => byteLength(seg.text) <= MAX_LOG_TOTAL_BYTES);
  segmentSelect.value = String(fit ? fit.i : ordered[0].i);
  segmentSelect.style.display = "block";

  selectedLogText = segments[Number(segmentSelect.value)].text;
  fileNameEl.innerHTML = `<span style="color:var(--red);">${escapeHtml(t("msg_log_too_big"))}` +
    `（全体で${sizeLabel(text)} / ${segments.length}区切り）</span>`;
}

const RATE_WINDOW_MS = 30 * 60 * 1000;

async function createReportWithLimit(contactRef, contactData, rateRef) {
  const run = (startNewWindow) => runTransaction(db, async (tx) => {
    const snap = await tx.get(rateRef);
    const prev = snap.exists() ? snap.data() : null;
    const startedAt = prev && prev.window_at && prev.window_at.toMillis ? prev.window_at.toMillis() : 0;
    const inWindow = !startNewWindow && prev && (Date.now() - startedAt) < RATE_WINDOW_MS;

    tx.set(rateRef, inWindow
      ? { window_at: prev.window_at, count: (prev.count || 0) + 1, last_at: serverTimestamp() }
      : { window_at: serverTimestamp(), count: 1, last_at: serverTimestamp() });

    tx.set(contactRef, contactData);
  });

  try {
    await run(false);
  } catch (err) {

    if (err && err.code === "permission-denied") await run(true);
    else throw err;
  }
}

async function nextReportNumber() {
  const ref = doc(db, "config", "counters");
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const next = (snap.exists() ? (snap.data().report_seq || 0) : 0) + 1;
      tx.set(ref, { report_seq: next }, { merge: true });
      return next;
    });
  } catch (err) {
    console.error("番号の採番に失敗しました", err);
    return null;
  }
}

async function saveLogChunks(chunks, source, filename, onProgress) {
  const base = {
    created_at: new Date().toISOString(),
    source,
    version: document.getElementById("report-version").disabled ? "" : (document.getElementById("report-version").value || ""),
    friendcode: paramFriendCode || "",
    filename: filename || "",
  };

  const firstRef = doc(collection(db, "logs"));
  const total = chunks.length;

  await setDoc(firstRef, { ...base, text: chunks[0], part: 1, total, group: firstRef.id });
  if (onProgress) onProgress(1, total);

  for (let i = 1; i < total; i++) {
    await addDoc(collection(db, "logs"), {
      ...base, text: chunks[i], part: i + 1, total, group: firstRef.id,
    });
    if (onProgress) onProgress(i + 1, total);
  }

  return firstRef.id;
}

function applyUrlParams() {
  const titleInput = document.getElementById("report-title");
  const contentInput = document.getElementById("report-content");

  if (paramTitle) titleInput.value = paramTitle;
  if (paramContent) contentInput.value = paramContent;

  if (paramLogDoc) {
    const zone = document.getElementById("upload-zone");
    if (zone) zone.style.display = "none";
    const pasteEl = document.getElementById("report-log");
    if (pasteEl) pasteEl.style.display = "none";
    const noteEl = document.getElementById("log-note");
    if (noteEl) noteEl.style.display = "none";
    const nameEl = document.getElementById("file-name");
    if (nameEl) nameEl.textContent = t("msg_log_attached");
  }

  if (paramContact) {

    titleInput.required = false;
    titleInput.placeholder = "（ログ添付だけなら省略できます）";
  }

  if (!paramContact && !paramTitle && !paramContent && !paramLogDoc && !paramFriendCode) return;
  document.getElementById("report").scrollIntoView({ behavior: "smooth", block: "start" });
  if (paramContact) {
    toast("受付済みの報告にログを添付できます");
  } else if (paramLogDoc) {
    toast(t("msg_log_from_game"));
  } else {
    toast(t("msg_from_game"));
  }
}
applyUrlParams();

const reportForm = document.getElementById("report-form");
const reportDone = document.getElementById("report-done");
const reportNotice = document.getElementById("report-notice");

function showDone() {
  reportForm.style.display = "none";
  reportNotice.style.display = "none";
  reportDone.style.display = "block";
  reportDone.scrollIntoView({ behavior: "smooth", block: "center" });
}

document.getElementById("done-again").addEventListener("click", () => {
  reportDone.style.display = "none";

  reportForm.style.display = "";
  if (t("report_notice")) reportNotice.style.display = "";
  document.getElementById("report-title").focus();
});

reportForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = document.getElementById("report-title").value.trim();
  const content = document.getElementById("report-content").value.trim();
  const category = categorySelect.value;
  const versionSelect = document.getElementById("report-version");
  const version = versionSelect.disabled ? "" : versionSelect.value;
  const progressBar = document.getElementById("upload-progress");
  const progressInner = progressBar.querySelector("div");

  if (!title && !paramContact) { toast(t("msg_need_title")); return; }

  const pastedLog = (document.getElementById("report-log")?.value || "").trim();

  try {

    const sender = await ensureAnonymousAuth().catch(err => {
      console.error("匿名ログインに失敗しました", err);
      return null;
    });

    let logDoc = paramLogDoc || null;

    const logText = selectedLogText || pastedLog;
    const logChunks = logText ? splitIntoChunks(logText) : [];
    if (byteLength(logText) > MAX_LOG_TOTAL_BYTES || logChunks.length > MAX_LOG_PARTS) {
      toast(t("msg_log_segment_big"));
      return;
    }
    if (!logDoc && logChunks.length > 0) {
      progressBar.style.display = "block";
      progressInner.style.width = "0%";
      logDoc = await saveLogChunks(
        logChunks,
        selectedLogText ? "web-file" : "web-paste",
        selectedLogName,
        (done, total) => {
          progressInner.style.width = `${Math.round((done / total) * 100)}%`;
        }
      );
      progressInner.style.width = "100%";
    }

    if (paramContact && !title && !content) {

      if (!logDoc) { toast("ログを選択または貼り付けてください"); return; }
      await updateDoc(doc(db, "contact", paramContact), { log_doc: logDoc });
      await fireWebhooks("log", {
        heading: "ログが添付されました",
        receipt: paramContact,
        color: 4179917,
      }, selectedImages);
      toast(t("msg_log_sent"));
    } else {

      const contactId = `web_${Date.now()}`;
      const number = await nextReportNumber();

      const contactData = {
        id: contactId,
        number,
        title,
        content: content || null,
        category,
        version: version || null,
        friendcode: paramFriendCode || null,
        platform: paramPlatform || null,
        au_version: paramAuVersion || null,
        log_url: null,
        log_doc: logDoc,
        status: "new",
        source: paramFriendCode ? "in-game" : "web-report-form",
        created_at: new Date().toISOString(),
      };

      const contactRef = doc(db, "contact", contactId);
      const admin = sender ? await isAdminUser(sender.uid) : false;
      if (sender && !admin) {
        await createReportWithLimit(
          contactRef,
          contactData,
          doc(db, "rate", rateLimitKey(paramFriendCode, sender.uid)));
      } else {
        await setDoc(contactRef, contactData);
      }
      await fireWebhooks("report", {
        heading: "新しい報告が届きました",
        receipt: number ? `#${String(number).padStart(4, "0")}` : contactId,
        title,
        content,
        category,
        version,
        friendcode: paramFriendCode,
        has_log: !!logDoc,
        has_image: selectedImages.length,
        color: 16755763,
      }, selectedImages);
      toast(t("msg_sent"));
    }

    showDone();
    e.target.reset();
    clearImages();
    selectedFile = null;
    selectedLogText = "";
    selectedLogName = "";
    logSegments = [];
    segmentSelect.style.display = "none";
    fileNameEl.textContent = "";
    progressBar.style.display = "none";
    progressInner.style.width = "0%";
  } catch (err) {
    console.error(err);
    progressBar.style.display = "none";
    progressInner.style.width = "0%";

    toast(err && err.code === "permission-denied" ? t("msg_too_often") : t("msg_failed"));
  }
});

onSite(applySiteToPage);
