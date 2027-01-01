import { canEmbed, enabled, start, confirm, webhook } from "./checkout.js";
import { page as servePage } from "./pages.js";
import catalog from "./catalog.json" with { type: "json" };
const publicRows = "active=1 AND approval='approved'";
const json = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (env.DB && /^\/p[0-9]+\.webp$/.test(path)) return json({}, 404);
    if (!path.startsWith("/api/"))
      return env.DB
        ? servePage(request, env, publicRows)
        : env.ASSETS.fetch(request);
    const db = env.DB;
    if (path === "/api/products" && request.method === "GET") {
      if (!db)
        return json({
          docs: catalog.map((p, i) => ({ ...p, id: i + 1 })),
          nextPage: null,
          preview: true,
        });
      const page = Number(url.searchParams.get("page") || 1);
      if (!Number.isSafeInteger(page) || page < 1 || page > 100000)
        return json({}, 400);
      const { results } = await db
        .prepare(
          "SELECT id,name,category,description,price,1+json_array_length(gallery) AS imageCount,'/api/images/'||id AS photo FROM ecsite_products WHERE " +
            publicRows +
            " ORDER BY id LIMIT 101 OFFSET ?",
        )
        .bind((page - 1) * 100)
        .all();
      return json({
        stripeTest: enabled(env),
        embedded: canEmbed(env),
        docs: results.slice(0, 100),
        nextPage: results.length > 100 ? page + 1 : null,
      });
    }
    const img = path.match(/^\/api\/images\/(\d+)(?:\/([1-5]))?$/);
    if (db && img && request.method === "GET") {
      const row = await db
        .prepare(
          "SELECT " +
            (img[2]
              ? "json_extract(gallery,'$[" + (Number(img[2]) - 1) + "]')"
              : "image_webp") +
            " AS image_webp FROM ecsite_products WHERE id=?" +
            " AND " +
            publicRows,
        )
        .bind(+img[1])
        .first();
      if (row?.image_webp)
        return new Response(
          Uint8Array.from(atob(row.image_webp), (c) => c.charCodeAt(0)),
          {
            headers: {
              "Content-Type": "image/webp",
              "Cache-Control": "no-store",
              "X-Content-Type-Options": "nosniff",
            },
          },
        );
    }
    if (db && path === "/api/stripe/webhook" && request.method === "POST")
      return webhook(env, request, json);
    if (db && ["/api/test-order", "/api/checkout", "/api/checkout/confirm"].includes(path) && request.method === "POST") {
      if (
        request.headers.get("origin") !== url.origin ||
        !request.headers.get("content-type")?.startsWith("application/json")
      )
        return json({}, 403);
      if (env.TEST_ORDERS) {
        const limit = await env.TEST_ORDERS.limit({
          key: request.headers.get("CF-Connecting-IP") || "unknown",
        });
        if (!limit.success)
          return Response.json(
            { error: "rate_limit" },
            {
              status: 429,
              headers: { "Retry-After": "60", "Cache-Control": "no-store" },
            },
          );
      }
      if (Number(request.headers.get("content-length") || Infinity) > 4096)
        return json({}, 413);
      const rows = await request.json().catch(() => null);
      if (path === "/api/checkout/confirm") return confirm(env, rows?.session, json);
      if (
        !Array.isArray(rows) ||
        !rows.length ||
        rows.length > 30 ||
        rows.some(
          (p) =>
            !p ||
            !Number.isSafeInteger(p.id) ||
            !Number.isInteger(p.qty) ||
            p.qty < 1 ||
            p.qty > 10,
        ) ||
        new Set(rows.map((p) => p.id)).size !== rows.length
      )
        return json({}, 400);
      const { results } = await db
        .prepare(
          "SELECT id,name,price FROM ecsite_products WHERE " +
            publicRows +
            " AND id IN (" +
            rows.map(() => "?").join(",") +
            ")",
        )
        .bind(...rows.map((p) => p.id))
        .all();
      if (results.length !== rows.length) return json({}, 409);
      let total = 0;
      for (const item of results) {
        const row = rows.find((p) => p.id === item.id);
        if (row.price !== item.price) return json({}, 409);
        item.qty = row.qty;
        total += item.price * item.qty;
      }
      if (path === "/api/checkout") return start(env, url.origin, results, total, json, url.searchParams.get("ui") === "embedded");
      const id = crypto.randomUUID();
      await db
        .prepare("INSERT INTO ecsite_test_orders(id,items,total) VALUES(?,?,?)")
        .bind(id, JSON.stringify(results), total)
        .run();
      return json({ id }, 201);
    }
    return json({}, 404);
  },
};
