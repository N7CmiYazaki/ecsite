import { jwtVerify, createRemoteJWKSet } from "jose";
import { initCMS } from "./cloud.mjs";
import html from "./out/ui.html";
const keys = new Map();
async function authenticate(request, env) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token || !env.ACCESS_ISS || !env.ACCESS_AUD) return null;
  if (!keys.has(env.ACCESS_ISS))
    keys.set(
      env.ACCESS_ISS,
      createRemoteJWKSet(new URL(env.ACCESS_ISS + "/cdn-cgi/access/certs")),
    );
  const { payload } = await jwtVerify(token, keys.get(env.ACCESS_ISS), {
    issuer: env.ACCESS_ISS,
    audience: env.ACCESS_AUD,
    algorithms: ["RS256"],
    requiredClaims: ["exp", "sub", "email"],
  });
  return payload.sub;
}
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};
const json = (data, status = 200) => Response.json(data, { headers, status });
const fail = (error, status = 400) => json({ error }, status);
export async function handle(request, env, admin) {
  if (!admin) return fail("ログインが必要です", 403);
  const url = new URL(request.url),
    path = url.pathname,
    method = request.method;
  if (method === "GET" && ["/", "/admin", "/admin/"].includes(path))
    return new Response(html, {
      headers: {
        ...headers,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'none'; connect-src 'self'; img-src 'self' data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      },
    });
  if (method === "GET" && path === "/api/items") {
    const { results } = await env.DB.prepare(
      "SELECT id,name,price,category,description,approval,active,updated_at,1+json_array_length(gallery) AS imageCount FROM ecsite_products ORDER BY id DESC",
    ).all();
    return json(results);
  }
  if (method === "GET" && path === "/api/orders") {
    return json(
      (
        await env.DB.prepare(
          "SELECT id,items,total,created_at,status FROM ecsite_test_orders ORDER BY created_at DESC LIMIT 200",
        ).all()
      ).results,
    );
  }
  const pic = path.match(/^\/api\/image\/(\d+)(?:\/([1-5]))?$/);
  if (method === "GET" && pic) {
    const row = await env.DB.prepare(
      "SELECT " +
        (pic[2]
          ? "json_extract(gallery,'$[" + (Number(pic[2]) - 1) + "]')"
          : "image_webp") +
        " AS image_webp FROM ecsite_products WHERE id=?",
    )
      .bind(Number(pic[1]))
      .first();
    if (!row?.image_webp) return fail("画像がありません", 404);
    return new Response(
      Uint8Array.from(atob(row.image_webp), (x) => x.charCodeAt(0)),
      { headers: { ...headers, "Content-Type": "image/webp" } },
    );
  }
  if (method !== "POST" || !["/api/items", "/api/orders"].includes(path))
    return fail("Not found", 404);
  if (
    request.headers.get("Origin") !== url.origin ||
    request.headers.get("Content-Type") !== "application/json" ||
    request.headers.get("X-Store-Admin") !== "1"
  )
    return fail("送信元を確認してください", 403);
  if (!request.body) return fail("入力してください");
  let size = 0;
  const bounded = request.body.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > 1800000) throw Error("容量超過");
        controller.enqueue(chunk);
      },
    }),
  );
  const body = await new Response(bounded).json().catch(() => null);
  if (size > 1800000) return fail("容量が大きすぎます", 413);
  if (!body) return fail("入力を確認してください");
  if (path === "/api/orders") {
    if (
      !["受付", "確認済み", "キャンセル"].includes(body.status) ||
      typeof body.id !== "string"
    )
      return fail("状態を確認してください");
    const result = await env.DB.prepare(
      "UPDATE ecsite_test_orders SET status=? WHERE id=? AND status=?",
    )
      .bind(body.status, body.id, body.previous)
      .run();
    return result.meta.changes
      ? json({ ok: true })
      : fail("更新済みです。再読み込みしてください", 409);
  }
  const { id, price, approval, active } = body;
  if (id != null && (!Number.isSafeInteger(id) || id < 1))
    return fail("ID が不正です");
  if (
    !Number.isInteger(price) ||
    price < 1 ||
    price > 10000000 ||
    !["pending", "approved", "rejected"].includes(approval) ||
    typeof active !== "boolean"
  )
    return fail("価格と公開状態を確認してください");
  const data = {
    price,
    approval,
    active,
    reviewedBy: approval === "pending" ? null : admin,
    updatedAt: new Date().toISOString(),
  };
  for (const k of ["name", "category", "description"]) {
    if (
      typeof body[k] !== "string" ||
      !body[k].trim() ||
      body[k].length > (k === "description" ? 5000 : 120)
    )
      return fail("商品名・カテゴリー・説明を確認してください");
    data[k] = body[k].trim();
  }
  let existing = [];
  if (id) {
    const old = await env.DB.prepare(
      "SELECT updated_at,image_webp,gallery FROM ecsite_products WHERE id=?",
    )
      .bind(id)
      .first();
    if (!old || old.updated_at !== body.updated_at)
      return fail("他の更新があります。一覧を再読み込みしてください", 409);
    existing = [old.image_webp, ...JSON.parse(old.gallery)];
  }
  // Numbers refer to the current product's immutable pre-edit positions.
  const requested =
    body.photos ??
    (body.imageWebp
      ? [body.imageWebp, ...existing.slice(1)]
      : existing.map((_, i) => i));
  if (!Array.isArray(requested) || !requested.length || requested.length > 6)
    return fail("商品画像は1〜6枚です");
  const images = requested.map((v) => (Number.isInteger(v) ? existing[v] : v));
  for (const img of images) {
    if (
      typeof img !== "string" ||
      img.length > 950000 ||
      !/^UklGR[A-Za-z0-9+/]+=*$/.test(img)
    )
      return fail("WebP画像を選択してください");
    let bytes;
    try {
      bytes = atob(img);
    } catch {
      return fail("画像が壊れています");
    }
    if (!bytes.startsWith("RIFF") || bytes.slice(8, 15) !== "WEBPVP8")
      return fail("画像形式を確認してください");
  }
  if (images.reduce((n, x) => n + x.length, 0) > 1650000)
    return fail(
      "画像の合計容量が大きすぎます。画像を縮小するか枚数を減らしてください",
      413,
    );
  data.imageWebp = images[0];
  data.gallery = JSON.stringify(images.slice(1));
  const cms = await initCMS(env);
  const options = { collection: "products", data, depth: 0 };
  const result = id
    ? await cms.update({ ...options, id })
    : await cms.create(options);
  return json({ id: result.id });
}
export default {
  async fetch(request, env) {
    const admin = await authenticate(request, env).catch(() => null);
    try {
      return await handle(request, env, admin);
    } catch {
      return fail("処理できませんでした。内容と接続を確認してください。", 500);
    }
  },
};
