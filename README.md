# tone. ストア

[公開ストア](https://ecsite.miyazakitoma.workers.dev/) ・ [ストア管理](https://ecsite-cms.miyazakitoma.workers.dev/admin)

このリポジトリでは、ストアと管理画面をそれぞれ独立した npm パッケージとして運用します。各アプリは個別のロックファイル、Worker、デプロイ設定を持ち、Cloudflare D1 の ecsite を共有します。

| ディレクトリ | Worker | 役割 |
|---|---|---|
| apps/web | ecsite | Astro、React、Motion、Tailwind CSS 4。公開商品、商品画像、カート、テスト注文 |
| apps/cms | ecsite-cms | Cloudflare Access、React 管理画面、Payload 3 Local API、D1 アダプター |

## 管理者の操作

1. 管理画面を開き、Cloudflare Access の管理者ポリシーに登録したメールアドレスとワンタイムコードでログインします。
2. 「商品を追加」または商品行を選びます。商品名、カテゴリー、説明、税込価格を入力し、画像を選びます。画像はブラウザ内で長辺最大 1100px の WebP に変換します。
3. 画像の変更時には承認状態が「審査中」に戻ります。「承認済み」と「販売中」の両方を設定して保存すると、ストアの再読み込みで表示されます。非公開にする場合は「販売中」を外して保存します。
4. 「テスト注文」で最新200件の明細を確認し、確認済みまたはキャンセルに変更できます。実決済・在庫引当・配送は行いません。

## 開発とテスト

Node.js 24、npm 11 を使用します。ルートで npm run setup を実行し、その後は以下のコマンドを使います。

| コマンド | 内容 |
|---|---|
| npm run dev | ストア開発サーバー（localhost:4321） |
| npm run cms | 従来の Next.js 版 Payload 標準管理画面（127.0.0.1:3000/admin） |
| npm run build | ストアと公開管理 Worker のビルド |
| npm test | ストアの公開制御とテスト注文の検証、ビルド、Miniflare での管理 API 統合テスト |
| npm run deploy:web | ストアのみを再デプロイ |
| npm run deploy:cms | 管理画面のみを再デプロイ |

公開版は Workers 上で Payload の商品作成・更新 API を使う専用の React 画面です。読み取りと注文状態の変更は D1 に直接問い合わせます。公開版には Next.js の管理画面、一般ユーザー登録、初期ユーザー作成ページを含めていません。Payload の CLI、リモート画像取得など Worker で使用しない機能は bundle.sh で分離しています。

従来のローカル版は初回に apps/cms/.env に秘密鍵を作り、SQLite の ecsite.db を使用します。ローカル版の作業を本番に混ぜないため、通常は CF_D1_TOKEN を設定せず、公開データは公開管理画面で編集してください。既存の publish.ts による片方向同期を明示的に有効にした場合、ローカルの同じ ID の商品で公開商品が上書きされます。

## Cloudflare 運用

- 両 Worker の設定は各アプリ直下の wrangler.json にあります。スキーマは apps/web/schema.sql です。既存の本番 DB は初期化済みです。
- 管理 Worker のドメイン全体に Access のメール許可ポリシーを設定します。アクセス対象を変更する際は Access のポリシーを編集してください。Worker は Access の署名、発行元、有効期限、アプリケーション AUD を検証します。プレビュー URL は無効です。
- 新規環境では Access を先に設定し、ACCESS_ISS と ACCESS_AUD、D1 の ID を合わせます。PAYLOAD_SECRET は Worker のシークレットとして設定します。秘密鍵やトークンを Git に含めないでください。
- 公開後はストアでの商品・画像表示と、未認証の管理 API が Access にリダイレクトされることを確認します。テスト用の Miniflare エントリーポイントは本番バンドルには含みません。

## 商品ギャラリー

公開管理画面で1商品につき1〜6枚をまとめて選択できます。矢印で順番を変え、先頭にした写真が一覧の表紙になります。変更後は再度「承認済み」を選択して保存します。画像はブラウザで WebP に変換されます。Base64 変換後の上限は各95万文字、合計165万文字です。

ストアではサムネイル、スワイプ、左右ボタン、キーボードの矢印キーで表示を変更できます。画像を押すと拡大表示します。1枚だけの商品では切り替え操作を表示しません。

既存環境で gallery 列がない場合のみ apps/web/migrations/001-gallery.sql を一度適用します。公開 D1 は適用済みです。追加画像は公開管理画面で管理します。開発用の Next.js 標準管理画面は引き続き表紙のみ対応しています。
