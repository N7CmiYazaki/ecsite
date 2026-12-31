import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
} from "payload";

async function execute(sql: string, params: unknown[]) {
  const { CF_ACCOUNT_ID, CF_D1_ID, CF_D1_TOKEN } = process.env;
  if (!CF_ACCOUNT_ID || !CF_D1_ID || !CF_D1_TOKEN)
    throw Error("Cloudflare D1 設定が不足しています");
  const res = await fetch(
    "https://api.cloudflare.com/client/v4/accounts/" +
      CF_ACCOUNT_ID +
      "/d1/database/" +
      CF_D1_ID +
      "/query",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + CF_D1_TOKEN,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ sql, params }),
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!res.ok || !(await res.json()).success)
    throw Error(
      "D1 への反映に失敗しました。設定を確認して再保存してください。",
    );
}
export const publish: CollectionAfterChangeHook = async ({ doc, req }) => {
  if (!process.env.CF_D1_TOKEN || !req.user) return doc;
  const image =
    doc.image &&
    (await req.payload.findByID({
      collection: "media",
      id: doc.image.id || doc.image,
      req,
    }));
  const file = image?.filename
    ? path.resolve("media", path.basename(image.filename))
    : /^\/p[0-7]\.webp$/.test(doc.photo || "")
      ? path.resolve("../web/public", path.basename(doc.photo))
      : null;
  if (!file && doc.approval === "approved")
    throw Error("承認には商品画像が必要です");
  let photo = "";
  if (file) {
    const buf = await sharp(await readFile(file))
      .rotate()
      .resize(1100, 1100, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    if (buf.length > 700000) throw Error("画像を縮小してください");
    photo = buf.toString("base64");
  }
  await execute(
    `INSERT INTO ecsite_products (id,name,category,description,price,active,approval,image_webp,reviewed_by)
 VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
 name=excluded.name, category=excluded.category, description=excluded.description,
 price=excluded.price,active=excluded.active,approval=excluded.approval,
 image_webp=excluded.image_webp, reviewed_by=excluded.reviewed_by, updated_at=CURRENT_TIMESTAMP`,
    [
      doc.id,
      doc.name,
      doc.category,
      doc.description,
      doc.price,
      doc.active ? 1 : 0,
      doc.approval,
      photo,
      doc.approval === "pending" ? null : String(req.user.id),
    ],
  );
  return doc;
};
export const withdraw: CollectionAfterDeleteHook = async ({ doc, req }) => {
  if (process.env.CF_D1_TOKEN && req.user)
    await execute(
      "UPDATE ecsite_products SET active=0,approval='rejected',updated_at=CURRENT_TIMESTAMP WHERE id=?",
      [doc.id],
    );
  return doc;
};
