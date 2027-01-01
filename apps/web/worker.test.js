import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import worker from "./worker.js";
test("only approved images and products can be read and ordered", async () => {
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
  const send = (id, price = 1650, qty = 2) => {
    let body = JSON.stringify([{ id, price, qty }]);
    return get("test-order", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://example.org",
        "Content-Length": String(body.length),
      },
      body,
    });
  };
  assert.equal((await (await get("products")).json()).docs.length, 1);
  assert.equal((await get("images/1")).status, 200);
  assert.equal((await (await get("products")).json()).docs[0].imageCount, 2);
  assert.equal(await (await get("images/1/1")).text(), "def");
  assert.equal((await get("images/1/2")).status, 404);
  for (let i of [2, 3]) {
    assert.equal((await get("images/" + i + "/1")).status, 404);
    assert.equal((await get("images/" + i)).status, 404);
    assert.equal((await send(i)).status, 409);
  }
  assert.equal((await send(1, 2)).status, 409);
  assert.equal((await send(1, 1650, 11)).status, 400);
  assert.equal((await send(1)).status, 201);
  assert.equal(
    d.prepare("SELECT total FROM ecsite_test_orders").get().total,
    3300,
  );
  env.TEST_ORDERS = { limit: async () => ({ success: false }) };
  assert.equal((await send(1)).status, 429);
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
  assert.match(detail, /property="og:image"/);
  assert.match(detail, /rel="canonical" href="https:\/\/example.org\/\?product=1"/);
  assert.doesNotMatch(detail, /<b>/);
  d.close();
});

test("Stripe sandbox verifies prices, payment and webhook, recording only once", async t => {
  const d = new DatabaseSync(":memory:");
  t.after(() => d.close());
  d.exec(readFileSync("schema.sql", "utf8"));
  d.exec("INSERT INTO ecsite_products(id,name,category,description,price,active,approval,image_webp) VALUES(1,'test','test','test',1650,1,'approved','YWJj')");
  const env = {
    STRIPE_KEY: "sk_live_invalid",
    STRIPE_WEBHOOK_SECRET: "whsec_mock",
    DB: { prepare: sql => ({ bind: (...args) => ({
      all: () => ({ results: d.prepare(sql).all(...args) }),
      run: () => d.prepare(sql).run(...args),
    }) }) },
  };
  const post = (path, data, signature = "") => {
    const body = JSON.stringify(data);
    return worker.fetch(new Request("https://example.org/api/" + path, {
      method: "POST", body,
      headers: { Origin: "https://example.org", "Content-Type": "application/json",
        "Content-Length": String(body.length), "Stripe-Signature": signature },
    }), env);
  };
  const cart = [{ id: 1, price: 1650, qty: 2 }];
  const s = { id: "cs_test_mock", amount_total: 3300, livemode: false,
    mode: "payment", status: "complete", currency: "jpy",
    payment_status: "unpaid", url: "https://checkout.stripe.com/c/pay/cs_test_mock" };
  t.mock.method(globalThis, "fetch", async (url, {body: encoded, redirect, headers}) => {
    assert.equal(headers["Stripe-Version"], "2025-03-31.basil");
    const body = encoded ? new URLSearchParams(encoded) : null;
    assert.equal(redirect, "manual");
    if (body) {
      assert.equal(body.get("line_items[0][price_data][unit_amount]"), "1650");
      s.metadata = Object.fromEntries([...body].filter(([k]) => k.startsWith("metadata["))
        .map(([k,v]) => [k.slice(9,-1),v]));
    }
    return Response.json(s);
  });
  assert.equal((await post("checkout", cart)).status, 503);
  env.STRIPE_KEY = "sk_test_mock";
  assert.equal((await post("checkout", [{...cart[0], price:1}])).status, 409);
  assert.equal((await post("checkout", cart)).status, 201);
  const confirm = () => post("checkout/confirm", {session:s.id});
  assert.equal((await confirm()).status, 409);
  s.payment_status = "paid";
  const event = {type:"checkout.session.completed", livemode:false, data:{object:s}};
  const now = Math.floor(Date.now()/1000);
  const { createHmac } = await import("node:crypto");
  const mac = createHmac("sha256", env.STRIPE_WEBHOOK_SECRET)
    .update(now + "." + JSON.stringify(event)).digest("hex");
  const hook = sig => post("stripe/webhook", event, "t=" + now + ",v1=" + sig);
  assert.equal((await hook("0".repeat(64))).status, 400);
  assert.equal(d.prepare("SELECT count(*) n FROM ecsite_test_orders").get().n, 0);
  assert.equal((await hook(mac)).status, 200);
  assert.equal((await confirm()).status, 200);
  assert.equal((await hook(mac)).status, 200);
  assert.deepEqual(d.prepare("SELECT total FROM ecsite_test_orders").all().map(r => r.total), [3300]);
});

test("embedded checkout requires a sandbox public key and skips redirects", async t => {
  const { start } = await import("./checkout.js");
  const env = { STRIPE_KEY: "sk_test_mock", STRIPE_WEBHOOK_SECRET: "whsec_mock",
    STRIPE_PUBLISHABLE_KEY: "pk_live_invalid" };
  const run = () => start(env, "https://example.org", [{id:1,price:100,name:"test",qty:1}],
    100, (data,status) => Response.json(data,{status}), true);
  assert.equal((await run()).status, 503);
  env.STRIPE_PUBLISHABLE_KEY = "pk_test_mock";
  t.mock.method(globalThis, "fetch", async (_, opts) => {
    const params = new URLSearchParams(opts.body);
    assert.equal(params.get("ui_mode"), "embedded");
    assert.equal(params.get("redirect_on_completion"), "never");
    for (const key of ["success_url","return_url","cancel_url"]) assert(!params.has(key));
    return Response.json({id:"cs_test_demo",livemode:false,amount_total:100,
      client_secret:"cs_test_demo_secret_sample",url:null});
  });
  const result = await run();
  assert.equal(result.status,201);
  assert.deepEqual(await result.json(), {session:"cs_test_demo",clientSecret:"cs_test_demo_secret_sample",
    publishableKey:"pk_test_mock"});
});
