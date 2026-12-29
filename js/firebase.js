// Firebaseの初期化だけをここに置く。ログイン画面・管理画面は重い common.js を読まずにこれだけ読む
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { firebaseConfig } from "./config.js";

export const app = initializeApp(firebaseConfig);

// 端末にキャッシュを持たせる。2回目以降は、サーバーの返事を待たずに前回のデータがすぐ出る
let _db;
try {
  _db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
} catch (err) {
  console.warn("オフラインキャッシュを使えないので通常モードで動きます", err);
  _db = getFirestore(app);
}
export const db = _db;
export const auth = getAuth(app);
