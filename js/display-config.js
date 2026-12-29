// ページに表示を出す・出さないはここで決める
window.SITE_DISPLAY = {

  nav_github: true,
  nav_wiki: true,
  nav_report: false,
  nav_admin: false,
  nav_theme: true,

  releases: false,
  report_form: true,
  policy: true,
  tech_limits: true,
  role_porting: true,
};

(function () {
  const el = document.documentElement;

  for (const key of Object.keys(window.SITE_DISPLAY)) {
    if (!window.SITE_DISPLAY[key]) el.classList.add("hide-" + key);
  }
  el.dataset.theme = "light";
  //ロゴが見えなくなっちゃうのでダークは削除済み～
})();
