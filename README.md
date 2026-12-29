# TownOfHost-Fun Web
プライバシーポリシーは[こちら](https://town-of-host-fun.web.app/privacy-policy)

## どこを編集するか

- ページの文章と配置: ルートの各 `.html` ファイル
- ヘッダーとフッター: 各ページのHTML内。同じ内容を各ページに置いてます
- 英語訳: `js/shared/i18n.js`
- 見た目: `css/`
- ページごとの動作: `js/pages/`
- 複数ページで使う処理: `js/shared/`
- 管理画面: `js/admin/`

日本語表示ではHTMLに書いた文章をそのまま表示します。英語表示では、`data-i18n` が付いた文章だけを `js/shared/i18n.js` の訳文に置き換えます。

## 外部から読み込む内容

- リリース情報: GitHub API
- Wiki本文: GitHub Wiki
- お問い合わせの設定と送信: Firebase

これらのデータ部分は、取得した内容をページ用JavaScriptが表示します。

## デプロイ

`main` にpushすると、`.github/workflows/deploy-firebase-hosting.yml` がFirebase Hostingへデプロイします。GitHub Actionsには `FIREBASE_SERVICE_ACCOUNT_TOWN_OF_HOST_FUN` シークレットが必要です。
こんなこと書いても仕方ないですね。
