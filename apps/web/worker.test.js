import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import worker from "./worker.js";
test("only approved images and products appear in the catalog", async () => {
  const d = new DatabaseSync(":memory:");
  d.exec(readFileSync("schema.sql", "utf8"));
  const env = {
    DB: {
      prepare(sql) {
        return {
          all: () => ({ results: d.prepare(sql).all() }),
          bind(...args) {
            const s = d.prepare(sql);
            return {
              all: () => ({ results: s.all(...args) }),
              first: () => s.get(...args),
              run: () => s.run(...args),
            };
          },
        };
      },
    },
  };
  for (const [i, status] of ["approved", "pending", "rejected"].entries()) {
    d.prepare(
      "INSERT INTO ecsite_products(id,name,category,description,price,active,approval,image_webp) VALUES(?, 'test','test','test',1650,1,?,'YWJj')",
    ).run(i + 1, status);
  }
  d.exec(`UPDATE ecsite_products SET gallery='["ZGVm"]'`);
  const get = (path, init) =>
    worker.fetch(new Request("https://example.org/api/" + path, init), env);
  assert.equal((await (await get("products")).json()).docs.length, 1);
  assert.equal((await get("images/1")).status, 200);
  assert.equal((await (await get("products")).json()).docs[0].imageCount, 2);
  assert.equal(await (await get("images/1/1")).text(), "def");
  assert.equal((await get("images/1/2")).status, 404);
  for (let i of [2, 3]) {
    assert.equal((await get("images/" + i + "/1")).status, 404);
    assert.equal((await get("images/" + i)).status, 404);

  }
  assert.equal((await (await get("products")).json()).mode, "catalog");
  for (const path of ["test-order", "checkout", "checkout?ui=embedded", "checkout/confirm", "stripe/webhook"]) {
    const r = await get(path, {method:"POST",body:"[]"});
    assert.equal(r.status,410);
    assert.equal((await r.json()).error,"catalog_only");
  }
  assert.equal(d.prepare("SELECT count(*) n FROM ecsite_test_orders").get().n, 0);
  assert.equal((await get("products", {method:"POST"})).status,405);
  assert.equal((await get("products", {method:"HEAD"})).status,200);
  env.ASSETS = {
    fetch: async () =>
      new Response('<html><head><title>old</title><meta name="description" content="old"></head></html>'),
  };
  const page = (path) => worker.fetch(new Request("https://example.org/" + path), env);
  assert.equal((await page("?product=2")).status, 404);
  assert.equal((await page("?category=none")).status, 404);
  const sitemap = await (await page("sitemap.xml")).text();
  assert.match(sitemap, /product=1/);
  assert.doesNotMatch(sitemap, /product=[23]/);
  assert.match(await (await page("?category=test")).text(), /CollectionPage/);
  d.prepare("UPDATE ecsite_products SET name=? WHERE id=1").run("</script><b>");
  const detail = await (await page("?product=1")).text();
  assert.match(detail, /"@type":"Product"/);
  assert.doesNotMatch(detail, /"offers"|"Offer"/);
  assert.match(detail, /property="og:image"/);
  assert.match(detail, /rel="canonical" href="https:\/\/example.org\/\?product=1"/);
  assert.doesNotMatch(detail, /<b>/);
  d.close();
});

test("catalog fails closed when the database is unavailable", async () => {
  const result = await worker.fetch(new Request("https://example.org/api/products"), {});
  assert.equal(result.status,503);
  assert.equal(result.headers.get("Permissions-Policy").includes("payment=()"), true);
});
