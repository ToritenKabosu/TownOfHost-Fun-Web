// トップの見出しに出す名前。開くたびにここから1つ選ばれる
// 増やしたいときはここに足すだけ
// 文字の大きさを変えたいときは { text: "...", size: "h2" } の形で書く
// size は h1 / h2 / h3 のほか "40px" みたいに直接書いてもいい。
window.SITE_HERO_NAMES = [
  "TownOfHost-Fun",
  "Town of Host-Fun",
  "TOHFの世界へようこそ",
  "Welcome to TownOfHost-Fun",
  "TOHFへようこそ",
];

// HTMLの見出しと同じ大きさ
window.HERO_SIZES = {
  h1: "2em",
  h2: "1.5em",
  h3: "1.17em",
  h4: "1em",
  h5: "0.83em",
  h6: "0.67em",
};

window.pickHeroName = function () {
  const names = window.SITE_HERO_NAMES;
  const fallback = { text: "TownOfHost-Fun", size: window.HERO_SIZES.h1 };
  if (!Array.isArray(names) || names.length === 0) return fallback;

  const picked = names[Math.floor(Math.random() * names.length)];
  if (typeof picked === "string") return { text: picked, size: window.HERO_SIZES.h1 };
  if (!picked || !picked.text) return fallback;

  const size = picked.size || "h1";
  return { text: picked.text, size: window.HERO_SIZES[size] || size };
};
