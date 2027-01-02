import { page as servePage } from "./pages.js";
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
    const response = await catalog(request, env);
    const headers = new Headers(response.headers);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    headers.set("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-src 'none'");
    headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
    return new Response(request.method === "HEAD" ? null : response.body, {
      status: response.status, headers,
    });
  },
};

async function catalog(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  // Stale checkout clients must never create orders, even if keys still exist.
  if (/^\/api\/(?:test-order|checkout|stripe\/webhook)(?:\/|$)/.test(path))
    return json({ error: "catalog_only" }, 410);
  if (!["GET", "HEAD"].includes(request.method)) return json({}, 405);
  if (/^\/p[0-9]+\.webp$/.test(path)) return json({}, 404);
  if (!path.startsWith("/api/"))
    return env.DB
      ? servePage(request, env, publicRows)
      : env.ASSETS.fetch(request);
  const db = env.DB;
  if (path === "/api/products") {
    if (!db) return json({ error: "catalog_unavailable" }, 503);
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
      mode: "catalog",
      docs: results.slice(0, 100),
      nextPage: results.length > 100 ? page + 1 : null,
    });
  }
  const img = path.match(/^\/api\/images\/(\d+)(?:\/([1-5]))?$/);
  if (db && img) {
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
  return json({}, 404);

}
