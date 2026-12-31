# tone. / ecsite

[ストア](https://ecsite.miyazakitoma.workers.dev/) は Astro・React・Motion・Tailwind CSS 4 と Cloudflare Workers で構成しています。ライトモード、日本円表示のデモです。商品と価格は架空で、実際の決済、配送、在庫確保は行いません。

## ローカル起動

Node.js 24 と npm 11 を使います。

```sh
npm ci
npm ci --prefix cms
npm run cms
```

http://127.0.0.1:3000/admin にアクセスして最初の管理者を作成します。別ターミナルで npm run dev を実行し http://localhost:4321 を開きます。初回は cms/.env に秘密鍵を生成し、ローカルの cms/ecsite.db に商品8点を登録します。ローカルの認証情報と原画像は非公開です。CMS を外部に公開する前に初期管理者を設定してください。

## 本番ストアと管理画面

Cloudflare で公開するのはストアと公開 API です。Payload CMS はローカルで起動します。管理者が商品の内容、画像、分類、承認状態を編集します。ローカルだけで試す場合は以下の設定を省略できます。

本番へ反映する場合は cms/.env に次の3項目を追加し、CMS を再起動してください。既存の PAYLOAD_SECRET は維持します。

- CF_ACCOUNT_ID に Cloudflare のアカウント ID
- CF_D1_ID に wrangler.json の ecsite の database_id
- CF_D1_TOKEN に対象アカウントの D1 編集権限を持つ API トークン

秘密情報はサーバー環境だけで管理します。設定後は、管理者が商品を保存すると該当 ID を D1 に反映します。画像だけを更新したときも該当商品を再保存してください。「販売中」かつ「承認済み」で表示されます。初期商品以外は画像の登録が必要です。承認状態は商品と画像で共通です。商品削除時には D1 側を非公開にします。D1 とローカルは別の保存先なので、複数の独立した CMS から同一 ID を編集しないでください。CMS の DB と media ディレクトリをバックアップしてください。

D1 の ecsite_products に商品、WebP 画像（Base64）、承認状態、確認者、更新時刻を保存します。公開ストアのテスト注文は ecsite_test_orders に保存され、Cloudflare の D1 Studio で確認できます。ローカルのテスト注文は Payload の注文一覧で確認できます。両環境の注文は独立しています。

## 検証と再デプロイ

- npm test で公開条件・価格・数量のテストと Astro ビルドを実行します。管理画面の初回起動後に npm test --prefix cms で型検査できます。
- デプロイ済みの D1 は初期化済みです。別の新規 DB を使う場合のみ wrangler.json のバインディングを変更し、schema.sql を適用してください。初回のデータは管理画面から保存します。
- Cloudflare へログイン済みの環境で npm run deploy を実行します。デプロイ時に本番 DB のデータを上書きしません。
- 公開前に販売者情報・返品条件、決済、在庫管理、配送処理、注文の重複防止、送信頻度制限を整備してください。
