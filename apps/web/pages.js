import { metadata, categoryPath, productPath } from "./src/metadata.js";
const escape = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
function renderHead(m) {
  return [
    "<title>" + escape(m.title) + "</title>",
    '<meta name="description" content="' + escape(m.description) + '">',
    '<link rel="canonical" href="' + escape(m.url) + '">',
    '<link rel="preload" as="image" fetchpriority="high" href="' +
      escape(m.image) +
      '">',
    '<meta name="twitter:card" content="summary_large_image">',
    ...Object.entries(m.og).map(
      ([k, v]) => '<meta property="' + k + '" content="' + escape(v) + '">',
    ),
    '<script id="store-schema" type="application/ld+json">' +
      JSON.stringify(m.schema).replaceAll("<", "\\u003c") +
      "</script>",
  ].join("");
}
const html = (body, status = 200) =>
  new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
function notFound() {
  return html(
    `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>ページが見つかりません | tone.</title><style>body{font:16px system-ui;color:#20241d;max-width:600px;margin:15vh auto;padding:24px}b{font:bold 46px Arial;letter-spacing:-3px}span{color:#e5652a}h1{font-size:clamp(22px,4vw,32px)}a{display:inline-block;background:#1f241d;color:white;text-decoration:none;border-radius:32px;padding:14px 24px;margin-top:18px}</style><b>tone<span>.</span></b><p>404</p><h1>ページが見つかりません</h1><p>URLが変更されたか、商品の公開が終了した可能性があります。</p><a href="/#items">商品一覧を見る →</a></html>`,
    404,
  );
}
export async function page(request, env, publicRows) {
  const url = new URL(request.url),
    { origin, pathname, searchParams: q } = url;
  if (pathname === "/robots.txt")
    return new Response(
      "User-agent: *\nAllow: /\nDisallow: /api/test-order\n" +
        "Content-Signal: search=yes,ai-input=yes,ai-train=yes,use=reference\n\n" +
        [
          "GPTBot", "OAI-SearchBot", "ChatGPT-User", "Google-Extended",
          "GoogleOther", "ClaudeBot", "Claude-User", "PerplexityBot",
          "Perplexity-User", "meta-externalagent", "CCBot", "Applebot-Extended",
          "Bytespider",
        ]
          .map((ua) => "User-agent: " + ua + "\nAllow: /\n")
          .join("\n") +
        "\nSitemap: " +
        origin +
        "/sitemap.xml\n",
    );
  if (pathname === "/sitemap.xml") {
    const { results } = await env.DB.prepare(
      "SELECT id,category FROM ecsite_products WHERE " +
        publicRows +
        " ORDER BY id",
    ).all();
    const paths = [
      "/",
      ...new Set(results.map((p) => categoryPath(p.category))),
      ...results.map((p) => productPath(p.id)),
    ];
    return new Response(
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        paths
          .map((p) => "<url><loc>" + escape(origin + p) + "</loc></url>")
          .join("") +
        "</urlset>",
      {
        headers: {
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": "public, max-age=60",
        },
      },
    );
  }
  if (pathname !== "/") {
    const asset = await env.ASSETS.fetch(request);
    return asset.status === 404 && !pathname.startsWith("/_astro/")
      ? notFound()
      : asset;
  }
  let product, category, cover;
  if (q.has("product")) {
    const id = q.get("product");
    if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(+id)) return notFound();
    product = await env.DB.prepare(
      "SELECT id,name,description,category,price,1+json_array_length(gallery) AS imageCount FROM ecsite_products WHERE " +
        publicRows +
        " AND id=?",
    )
      .bind(+id)
      .first();
    if (!product) return notFound();
    product.photo = "/api/images/" + product.id;
  } else if (q.has("category")) {
    category = q.get("category");
    const first = await env.DB.prepare(
      "SELECT id FROM ecsite_products WHERE " +
        publicRows +
        " AND category=? ORDER BY id LIMIT 1",
    )
      .bind(category)
      .first();
    if (!first) return notFound();
    cover = "/api/images/" + first.id;
  }
  const asset = await env.ASSETS.fetch(new Request(origin + "/"));
  if (!asset.ok) return asset;
  const head = renderHead(metadata(origin, product, category, cover));
  return html(
    (await asset.text()).replace(
      /<title>[^<]*<\/title>\s*<meta name="description"[^>]*>/,
      () => head,
    ),
  );
}
