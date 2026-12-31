import { Miniflare } from "miniflare";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const script = readFileSync("out/worker.mjs", "utf8");
const config = JSON.parse(readFileSync("wrangler.json"));
const mf = new Miniflare({
  modules: [
    {
      type: "ESModule",
      path: "api.mjs",
      contents: `import prod,{handle} from "./worker.mjs";export default {fetch(req,env){return req.headers.has("local-test")?handle(req,env,"test"):prod.fetch(req,env)}}`,
    },
    { type: "ESModule", path: "worker.mjs", contents: script },
  ],
  compatibilityDate: config.compatibility_date,
  compatibilityFlags: config.compatibility_flags,
  d1Databases: ["DB"],
  bindings: { ...config.vars, PAYLOAD_SECRET: crypto.randomUUID() },
});
try {
  const db = await mf.getD1Database("DB");
  for (const q of readFileSync("../web/schema.sql", "utf8").split(";"))
    if (q.trim()) await db.prepare(q).run();
  const origin = "https://test.local";
  const call = (path, body, headers = {}) =>
    mf.dispatchFetch(origin + path, {
      method: body ? "POST" : "GET",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        "X-Store-Admin": "1",
        "local-test": "yes",
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  assert.equal((await mf.dispatchFetch(origin + "/api/items")).status, 403);
  assert.equal(
    (
      await mf.dispatchFetch(origin + "/admin", {
        headers: { "cf-access-jwt-assertion": "invalid" },
      })
    ).status,
    403,
  );
  const item = {
    name: "test",
    category: "sample",
    price: 150,
    description: "test content",
    approval: "pending",
    active: true,
    imageWebp: readFileSync("../web/public/p5.webp").toString("base64"),
  };
  assert.equal(
    (await call("/api/items", item, { Origin: "https://different.example" }))
      .status,
    403,
  );
  const cover = item.imageWebp;
  const second = readFileSync("../web/public/p4.webp").toString("base64");
  item.photos = [cover, second];
  assert.equal(
    (await call("/api/items", { ...item, photos: Array(7).fill(cover) }))
      .status,
    400,
  );
  const created = await call("/api/items", item);
  assert.equal(created.status, 200);
  const list = await (await call("/api/items")).json();
  assert.equal(list.length, 1);
  assert.equal(list[0].approval, "pending");
  assert.equal((await call("/api/image/1")).status, 200);
  assert.equal(list[0].imageCount, 2);
  const photo = async (suffix) =>
    Buffer.from(
      await (await call("/api/image/1" + suffix)).arrayBuffer(),
    ).toString("base64");
  assert.equal(await photo("/1"), second);
  const edited = {
    ...list[0],
    photos: [1, 0],
    active: true,
    approval: "approved",
    price: 180,
  };
  assert.equal((await call("/api/items", edited)).status, 200);
  assert.equal((await call("/api/items", edited)).status, 409);
  assert.equal(
    (
      await db
        .prepare(
          "SELECT price FROM ecsite_products WHERE active=1 AND approval='approved'",
        )
        .first()
    ).price,
    180,
  );
  assert.equal(await photo(""), second);
  assert.equal(await photo("/1"), cover);
  const current = (await (await call("/api/items")).json())[0];
  assert.equal(
    (await call("/api/items", { ...current, active: true, photos: [0] }))
      .status,
    200,
  );
  assert.equal((await call("/api/image/1/1")).status, 404);
  await db
    .prepare(
      "INSERT INTO ecsite_test_orders(id,items,total) VALUES('test','[]',180)",
    )
    .run();
  assert.equal(
    (
      await call("/api/orders", {
        id: "test",
        status: "確認済み",
        previous: "受付",
      })
    ).status,
    200,
  );
  assert.equal(
    (await (await call("/api/orders")).json())[0].status,
    "確認済み",
  );
  console.log("CMS integration OK");
} finally {
  await mf.dispose();
}
