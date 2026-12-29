import {
  signInWithEmailAndPassword, signOut, onAuthStateChanged,
  GithubAuthProvider, signInWithPopup, deleteUser, getAdditionalUserInfo
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, getDoc, setDoc, updateDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db, auth } from "../shared/firebase.js";

const $ = (id) => document.getElementById(id);
const errorBox = $("login-error");
const githubBtn = $("github-login-btn");
const emailBtn = $("admin-login-btn");

let attempting = false;   // ボタンを押してログインしている最中か
let busy = false;

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.hidden = !msg;
}

function setBusy(on) {
  busy = on;
  for (const b of [githubBtn, emailBtn]) {
    if (on) b.setAttribute("aria-busy", "true"); else b.removeAttribute("aria-busy");
  }
}

function authErrorMessage(err) {
  switch (err && err.code) {
    case "auth/invalid-email": return "メールアドレスの形式が正しくありません。";
    case "auth/missing-password": return "パスワードを入力してください。";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found": return "メールアドレスまたはパスワードが違います。";
    case "auth/user-disabled": return "このアカウントは無効化されています。";
    case "auth/too-many-requests": return "試行回数が多すぎます。しばらく待ってからお試しください。";
    case "auth/network-request-failed": return "ネットワークエラーです。接続を確認してください。";
    case "auth/operation-not-allowed":
      return "このログイン方法がFirebaseで有効になっていません。コンソールの Authentication > Sign-in method で有効にしてください。";
    case "auth/popup-blocked": return "ポップアップがブロックされました。ブラウザの設定で許可してください。";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request": return "ログインを中止しました。";
    case "auth/account-exists-with-different-credential":
      return "同じメールアドレスの別のログイン方法が既に登録されています。";
    case "auth/unauthorized-domain":
      return "このドメインからのログインが許可されていません（Authentication > Settings > 承認済みドメイン）。";
    default: return `ログインに失敗しました（${(err && err.code) || err}）`;
  }
}

function readInviteCode() {
  return $("invite-code").value.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
}

function goAdmin() {
  try { localStorage.setItem("tohf-admin", "1"); } catch { }
  location.replace("/admin");
}

async function discardAccount(user) {
  try { await deleteUser(user); }
  catch (err) { console.error(err); try { await signOut(auth); } catch { } }
}

// ログイン後の判定。管理者なら /admin へ、招待コードがあれば登録、どちらでもなければ追い返す
async function handleUser(user, { invite = "", githubLogin = "" } = {}) {
  const snap = await getDoc(doc(db, "admins", user.uid));

  if (snap.exists()) {
    if (githubLogin && (snap.data() || {}).github_login !== githubLogin) {
      updateDoc(doc(db, "admins", user.uid), { github_login: githubLogin }).catch(console.error);
    }
    goAdmin();
    return;
  }

  if (invite) {
    try {
      await setDoc(doc(db, "admins", user.uid), {
        invite,
        label: githubLogin || user.displayName || user.email || "",
        github_login: githubLogin || "",
        added_at: new Date().toISOString(),
      });
      await updateDoc(doc(db, "invites", invite), {
        used: true, used_by: user.uid, used_at: new Date().toISOString(),
      });
      goAdmin();
    } catch (err) {
      console.error(err);
      showError("招待コードが正しくないか、すでに使われています。");
      await discardAccount(user);
      setBusy(false);
    }
    return;
  }

  showError(attempting ? "このアカウントには権限がありません。" : "");
  await discardAccount(user);
  setBusy(false);
}

async function attempt(signIn, githubFlow) {
  if (busy) return;
  showError("");
  setBusy(true);
  attempting = true;
  const invite = readInviteCode();
  try {
    const result = await signIn();
    let githubLogin = "";
    if (githubFlow) {
      const info = getAdditionalUserInfo(result);
      githubLogin = (info && info.username) || "";
    }
    await handleUser(result.user, { invite, githubLogin });
  } catch (err) {
    console.error(err);
    showError(err && err.code ? authErrorMessage(err) : `権限の確認に失敗しました（${(err && err.message) || err}）`);
    setBusy(false);
    if (auth.currentUser && !auth.currentUser.isAnonymous) { try { await signOut(auth); } catch { } }
  } finally {
    attempting = false;
  }
}

githubBtn.addEventListener("click", () =>
  attempt(() => signInWithPopup(auth, new GithubAuthProvider()), true));

$("email-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const email = $("admin-email").value.trim();
  const password = $("admin-password").value;
  if (!email || !password) { showError("メールアドレスとパスワードを入力してください。"); return; }
  attempt(() => signInWithEmailAndPassword(auth, email, password), false);
});

// すでにログイン済みで開いたとき（ログイン状態の復元）
onAuthStateChanged(auth, async (user) => {
  if (attempting || !user || user.isAnonymous) return;
  try { await handleUser(user); }
  catch (err) { console.error(err); }
});
