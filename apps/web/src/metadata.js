export const categoryPath = (category) =>
  category === "すべて"
    ? "/#items"
    : "/?category=" + encodeURIComponent(category);
export const productPath = (id) => "/?product=" + id;

export function metadata(origin, product, category, cover) {
  const home = origin + "/";
  const group = product?.category || category;
  const groupURL = group ? origin + categoryPath(group) : home;
  const url = product ? origin + productPath(product.id) : groupURL;
  const title =
    product?.name || category
      ? (product?.name || category) + " | tone."
      : "tone. | オンラインストア";
  const description = product
    ? product.description.slice(0, 160)
    : category
      ? category + "の商品一覧。tone. のデモストアで商品を比較できます。"
      : "日用品、ファッション、インテリア、家電を扱う、tone. のオンラインストア。";
  const image = new URL(product?.photo || cover || "/hero.webp", home).href;
  const links = [["ホーム", home]];
  if (group) links.push([group, groupURL]);
  if (product) links.push([product.name, url]);
  const schema = [
    {
      "@type": "BreadcrumbList",
      itemListElement: links.map(([name, item], i) => ({
        "@type": "ListItem",
        position: i + 1,
        name,
        item,
      })),
    },
  ];
  if (product)
    schema.push({
      "@type": "Product",
      name: product.name,
      sku: String(product.id),
      category: group,
      url,
      description: product.description,
      image: Array.from({ length: product.imageCount || 1 }, (_, i) =>
        i ? image + "/" + i : image,
      ),
      offers: {
        "@type": "Offer",
        price: product.price,
        priceCurrency: "JPY",
        url,
        description: "デモ展示のみ・購入不可",
      },
    });
  else
    schema.push({
      "@type": category ? "CollectionPage" : "WebSite",
      url,
      name: title,
      description,
      image,
    });
  return {
    title,
    url,
    description,
    image,
    og: {
      "og:site_name": "tone.",
      "og:locale": "ja_JP",
      "og:type": product ? "product" : "website",
      "og:url": url,
      "og:title": title,
      "og:description": description,
      "og:image": image,
      "og:image:alt": product?.name || category || "tone. の商品特集",
    },
    schema: { "@context": "https://schema.org", "@graph": schema },
  };
}
export function syncHead(meta) {
  document.title = meta.title;
  const update = (tag, key, value, attr, content) => {
    let node = document.head.querySelector(
      tag + "[" + key + '="' + value + '"]',
    );
    if (!node) {
      node = document.createElement(tag);
      node.setAttribute(key, value);
      if (tag === "script") node.type = "application/ld+json";
      document.head.append(node);
    }
    if (attr) node.setAttribute(attr, content);
    else node.textContent = content;
  };
  update("link", "rel", "canonical", "href", meta.url);
  update("meta", "name", "description", "content", meta.description);
  for (const [k, v] of Object.entries(meta.og))
    update("meta", "property", k, "content", v);
  update("script", "id", "store-schema", null, JSON.stringify(meta.schema));
}
