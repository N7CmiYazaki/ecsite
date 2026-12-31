import { publish, withdraw } from "./publish";
import { buildConfig, headersWithCors } from "payload";
import { sqliteAdapter } from "@payloadcms/db-sqlite";
import { ja } from "@payloadcms/translations/languages/ja";
import sharp from "sharp";
import catalog from "../web/catalog.json";

export default buildConfig({
  secret: process.env.PAYLOAD_SECRET!,
  sharp,
  db: sqliteAdapter({ client: { url: "file:./ecsite.db" } }),
  i18n: { supportedLanguages: { ja }, fallbackLanguage: "ja" },
  cors: [
    process.env.STORE_URL || "http://localhost:4321",
    "http://127.0.0.1:4321",
  ],
  admin: { user: "users", importMap: { baseDir: process.cwd() } },
  collections: [
    { slug: "users", auth: true, fields: [] },
    {
      slug: "media",
      labels: { singular: "画像", plural: "画像" },
      access: { read: () => true },
      upload: { mimeTypes: ["image/jpeg", "image/webp", "image/png"] },
      fields: [],
    },
    {
      slug: "products",
      hooks: { afterChange: [publish], afterDelete: [withdraw] },
      labels: { singular: "商品", plural: "商品" },
      admin: {
        useAsTitle: "name",
        defaultColumns: ["name", "category", "price", "active", "approval"],
      },
      access: {
        read: ({ req }) =>
          req.user
            ? true
            : { active: { equals: true }, approval: { equals: "approved" } },
      },
      fields: [
        { name: "name", type: "text", label: "商品名", required: true },
        { name: "category", type: "text", label: "カテゴリー", required: true },
        {
          name: "price",
          type: "number",
          label: "税込価格（円）",
          min: 1,
          max: 10000000,
          required: true,
          validate: (v: any) => Number.isInteger(v) || "整数を入力してください",
        },
        {
          name: "description",
          type: "textarea",
          label: "説明",
          required: true,
        },
        {
          name: "image",
          type: "upload",
          relationTo: "media",
          label: "商品画像",
        },
        {
          name: "approval",
          label: "商品・画像の公開承認",
          type: "select",
          required: true,
          defaultValue: "pending",
          options: [
            { label: "審査中", value: "pending" },
            { label: "承認済み", value: "approved" },
            { label: "差し戻し", value: "rejected" },
          ],
        },
        { name: "photo", type: "text", admin: { hidden: true } },
        {
          name: "active",
          type: "checkbox",
          label: "販売中",
          defaultValue: true,
        },
      ],
    },
    {
      slug: "orders",
      labels: { singular: "テスト注文", plural: "テスト注文" },
      admin: { defaultColumns: ["id", "total", "status", "createdAt"] },
      fields: [
        {
          name: "items",
          type: "json",
          label: "注文明細",
          required: true,
          admin: { readOnly: true },
        },
        {
          name: "total",
          type: "number",
          label: "合計",
          required: true,
          admin: { readOnly: true },
        },
        {
          name: "status",
          type: "select",
          label: "状態",
          defaultValue: "受付",
          options: ["受付", "確認済み", "キャンセル"],
        },
      ],
    },
  ],
  async onInit(payload) {
    if (
      process.env.NODE_ENV === "development" &&
      !(await payload.count({ collection: "users" })).totalDocs &&
      !(await payload.count({ collection: "products" })).totalDocs
    )
      for (const data of catalog)
        await payload.create({
          collection: "products",
          data: { ...data, active: true, approval: "approved" },
        });
  },
  endpoints: [
    {
      path: "/test-order",
      method: "post",
      handler: async (req) => {
        const reply = (data: object, status = 200) =>
          Response.json(data, {
            status,
            headers: headersWithCors({ headers: new Headers(), req }),
          });
        if (
          process.env.NODE_ENV !== "development" &&
          process.env.ENABLE_TEST_ORDERS !== "true"
        )
          return reply({}, 403);
        const rows = await req.json?.().catch(() => null);
        if (!Array.isArray(rows) || !rows.length || rows.length > 100)
          return reply({}, 400);
        let total = 0;
        const items = [],
          seen = new Set();
        for (const row of rows) {
          if (
            !row ||
            !Number.isSafeInteger(row.id) ||
            seen.has(row.id) ||
            !Number.isInteger(row.qty) ||
            row.qty < 1 ||
            row.qty > 10
          )
            return reply({}, 400);
          seen.add(row.id);
          const p = await req.payload.findByID({
            collection: "products",
            id: row.id,
            disableErrors: true,
          });
          if (!p?.active || p.approval !== "approved" || p.price !== row.price)
            return reply({}, 409);
          items.push({ id: p.id, name: p.name, price: p.price, qty: row.qty });
          total += p.price * row.qty;
        }
        const order = await req.payload.create({
          collection: "orders",
          data: { items, total, status: "受付" },
        });
        return reply({ id: order.id });
      },
    },
  ],
});
