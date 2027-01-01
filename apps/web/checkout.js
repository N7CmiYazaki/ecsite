const endpoint = "https://api.stripe.com/v1/checkout/sessions";
const encoder = new TextEncoder();

export function enabled(env) {
  return /^sk_test_\w+$/.test(env.STRIPE_KEY) &&
    /^whsec_\w+$/.test(env.STRIPE_WEBHOOK_SECRET);
}

async function stripe(env, path, body) {
  const response = await fetch(endpoint + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + env.STRIPE_KEY,
      "Stripe-Version": "2025-03-31.basil",
      ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: body?.toString(),
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    // Never expose Stripe response bodies or credentials to the browser.
    const reason = [401, 403].includes(response.status) ? "stripe_auth"
      : response.status === 400 ? "stripe_request" : "stripe_unavailable";
    throw Object.assign(Error("Stripe unavailable"), { reason });
  }
  return response.json();
}

export function canEmbed(env) {
  return enabled(env) && /^pk_test_\w+$/.test(env.STRIPE_PUBLISHABLE_KEY);
}

export async function start(env, origin, items, total, json, embedded = false) {
  if (embedded && !canEmbed(env)) return json({}, 503);
  if (!enabled(env)) return json({}, 503);
  if (total < 50 || total > 99999999) return json({}, 422);
  const body = new URLSearchParams({
    mode: "payment", locale: "ja",
    "payment_method_types[0]": "card",
    "adaptive_pricing[enabled]": "false",
    "metadata[store]": "tone-demo-v1",
    "metadata[order]": crypto.randomUUID(),
    "metadata[count]": String(items.length),
    "custom_text[submit][message]": "デモ専用です。テストデータのみ入力してください。実際の請求や発送はありません。",
    ...(embedded ? {
      ui_mode: "embedded",
      redirect_on_completion: "never",
    } : {
    success_url: origin + "/?checkout=success",
    cancel_url: origin + "/?checkout=cancel",
    }),
  });
  for (const [i, item] of items.entries()) {
    const key = "line_items[" + i + "]";
    const snapshot = JSON.stringify(item);
    if (snapshot.length > 500 || !Number.isSafeInteger(item.price) || item.price < 0)
      return json({}, 422);
    body.set("metadata[item" + i + "]", snapshot);
    body.set(key + "[quantity]", item.qty);
    body.set(key + "[price_data][currency]", "jpy");
    body.set(key + "[price_data][unit_amount]", item.price);
    body.set(key + "[price_data][product_data][name]", item.name);
  }
  try {
    const s = await stripe(env, "", body);
    if (s.livemode !== false || !/^cs_test_\w+$/.test(s.id) ||
        s.amount_total !== total || (embedded
          ? !s.client_secret?.startsWith(s.id + "_secret_")
          : new URL(s.url).origin !== "https://checkout.stripe.com"))
      return json({ error: "stripe_session" }, 502);
    if (embedded) return json({
      session: s.id, clientSecret: s.client_secret, publishableKey: env.STRIPE_PUBLISHABLE_KEY,
    }, 201);
    return json({ url: s.url, session: s.id }, 201);
  } catch (err) {
    return json({ error: err.reason || "stripe_unavailable" }, 502);
  }
}

// Both the signed event and the verified return can arrive first.
async function record(env, s, json) {
  const m = s.metadata;
  if (m?.store !== "tone-demo-v1" || s.livemode !== false ||
      s.mode !== "payment" || s.status !== "complete" ||
      s.payment_status !== "paid" || s.currency !== "jpy" ||
      !/^cs_test_\w+$/.test(s.id) || !/^[a-f0-9-]{36}$/.test(m.order) ||
      !Number.isInteger(+m.count) || +m.count < 1 || +m.count > 30)
    return json({}, 409);
  const items = Array.from({ length: +m.count }, (_, i) => JSON.parse(m["item" + i]));
  const total = items.reduce((sum, p) => sum + p.qty * p.price, 0);
  if (total !== s.amount_total || total < 50) return json({}, 409);
  await env.DB.prepare(
    "INSERT INTO ecsite_test_orders(id,items,total) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING",
  ).bind(m.order, JSON.stringify(items), total).run();
  return json({ id: m.order });
}

export async function confirm(env, session, json) {
  if (!enabled(env) || typeof session !== "string" || !/^cs_test_\w{1,240}$/.test(session))
    return json({}, 400);
  try {
    const s = await stripe(env, "/" + session);
    if (s.id !== session) return json({}, 409);
    return await record(env, s, json);
  } catch {
    return json({}, 502);
  }
}

export async function webhook(env, request, json) {
  if (!enabled(env)) return json({}, 503);
  const parts = (request.headers.get("stripe-signature") || "").split(",");
  const time = parts.find(p => p.startsWith("t="))?.slice(2);
  if (!/^\d+$/.test(time) || Math.abs(Date.now()/1000 - Number(time)) > 300)
    return json({}, 400);
  if (Number(request.headers.get("content-length") || Infinity) > 262144)
    return json({}, 413);
  const raw = await request.text();
  const key = await crypto.subtle.importKey("raw", encoder.encode(env.STRIPE_WEBHOOK_SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  for (const part of parts) {
    if (!/^v1=[a-f0-9]{64}$/.test(part)) continue;
    const sig = Uint8Array.from(part.slice(3).match(/../g), b => parseInt(b, 16));
    if (!await crypto.subtle.verify("HMAC", key, sig, encoder.encode(time + "." + raw))) continue;
    const event = JSON.parse(raw);
    if (event.type !== "checkout.session.completed" || event.livemode !== false ||
        event.data.object.metadata?.store !== "tone-demo-v1") return json({});
    return record(env, event.data.object, json);
  }
  return json({}, 400);
}
