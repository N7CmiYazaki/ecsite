import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
const yen = (v) => "¥" + v.toLocaleString("ja-JP");
const labels = {
  pending: "審査中",
  approved: "承認済み",
  rejected: "差し戻し",
};
const product = {
  name: "",
  category: "",
  description: "",
  price: "",
  active: false,
  approval: "pending",
};
async function api(view, body) {
  const result = await fetch(
    "/api/" + view,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Store-Admin": "1" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!result.headers.get("content-type")?.includes("application/json"))
    throw Error("再ログインしてください");
  const data = await result.json();
  if (!result.ok) throw Error(data.error);
  return data;
}
async function encode(file) {
  if (file.size > 12000000) throw Error("12MB以内の画像を選択してください");
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1100 / Math.max(image.width, image.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(image.width * scale));
  c.height = Math.max(1, Math.round(image.height * scale));
  c.getContext("2d").drawImage(image, 0, 0, c.width, c.height);
  image.close();
  const data = c.toDataURL("image/webp", 0.83);
  if (!data.startsWith("data:image/webp;") || data.length > 950000)
    throw Error("画像を縮小して再試行してください");
  return data.split(",")[1];
}
function App() {
  const [tab, setTab] = useState("items"),
    [items, setItems] = useState([]),
    [orders, setOrders] = useState([]),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState(""),
    [edit, setEdit] = useState(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, fail] = useState("");
  const dialog = useRef();
  async function run(fn) {
    setBusy(true);
    fail("");
    setMessage("");
    try {
      await fn();
    } catch (e) {
      fail(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function reload() {
    const [p, o] = await Promise.all([api("items"), api("orders")]);
    setItems(p);
    setOrders(o);
  }
  useEffect(() => {
    run(reload);
  }, []);
  useEffect(() => {
    if (edit) dialog.current.showModal();
    else dialog.current.close();
  }, [!!edit]);
  function open(p) {
    fail("");
    setEdit({ ...p, active: !!p.active });
  }
  function patch(k, v) {
    setEdit((x) => ({ ...x, [k]: v }));
  }
  const visible = items.filter(
    (x) =>
      (x.name + x.category)
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (!filter || filter === x.approval),
  );
  const msg = (
    <div role="status" className={error ? "err" : "ok"}>
      {error || message}
    </div>
  );
  return (
    <>
      <header>
        <div>
          <b>
            tone<span>.</span>
          </b>
          <strong>ストア管理</strong>
        </div>
        <div>
          <a
            target="_blank"
            rel="noopener"
            href="https://ecsite.miyazakitoma.workers.dev"
          >
            ストアを見る ↗
          </a>
          <a href="/cdn-cgi/access/logout">ログアウト</a>
        </div>
      </header>
      <main>
        <nav>
          {[
            ["items", "商品"],
            ["orders", "テスト注文"],
          ].map(([k, v]) => (
            <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>
              {v}
            </button>
          ))}
          <button
            className="refresh"
            disabled={busy}
            onClick={() => run(reload)}
          >
            ↻ 更新
          </button>
        </nav>
        {!edit && msg}
        {tab === "items" ? (
          <>
            <div className="bar">
              <h1>
                商品一覧 <small>{visible.length}件</small>
              </h1>
              <button className="primary" onClick={() => open(product)}>
                ＋ 商品を追加
              </button>
            </div>
            <div className="filters">
              <input
                type="search"
                placeholder="商品名・カテゴリーで検索"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <select
                aria-label="承認状態"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">すべての状態</option>
                {Object.entries(labels).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <section>
              {visible.map((p) => (
                <button className="row" key={p.id} onClick={() => open(p)}>
                  <img
                    loading="lazy"
                    alt=""
                    src={
                      "/api/image/" +
                      p.id +
                      "?v=" +
                      encodeURIComponent(p.updated_at)
                    }
                  />
                  <div>
                    <strong>{p.name}</strong>
                    <small>
                      {p.category} ・ {yen(p.price)}
                    </small>
                  </div>
                  <span
                    className={
                      p.active && p.approval === "approved"
                        ? "badge live"
                        : "badge"
                    }
                  >
                    {p.approval === "approved"
                      ? p.active
                        ? "公開中"
                        : "非公開"
                      : labels[p.approval]}
                  </span>
                  <span>›</span>
                </button>
              ))}
              {!visible.length && (
                <p>{busy ? "読み込み中…" : "該当する商品はありません。"}</p>
              )}
            </section>
          </>
        ) : (
          <>
            <h1>テスト注文</h1>
            <p>最新200件まで表示します。請求や発送は行われません。</p>
            <section>
              {orders.map((o) => (
                <div className="order" key={o.id}>
                  <div>
                    <small>
                      {new Date(
                        o.created_at.replace(" ", "T") + "Z",
                      ).toLocaleString("ja-JP")}{" "}
                      ・ {o.id.slice(0, 8)}
                    </small>
                    {JSON.parse(o.items).map((p) => (
                      <p key={p.id}>
                        {p.name} × {p.qty}
                      </p>
                    ))}
                    <strong>{yen(o.total)}</strong>
                  </div>
                  <select
                    aria-label="注文状態"
                    disabled={busy}
                    value={o.status}
                    onChange={(e) => {
                      const status = e.target.value;
                      run(async () => {
                        await api("orders", {
                          id: o.id,
                          status,
                          previous: o.status,
                        });
                        await reload();
                        setMessage("注文状態を変更しました");
                      });
                    }}
                  >
                    {["受付", "確認済み", "キャンセル"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </div>
              ))}
              {!orders.length && <p>テスト注文はありません。</p>}
            </section>
          </>
        )}
      </main>
      <dialog
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) setEdit(null);
        }}
      >
        {edit && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await api("items", { ...edit, price: Number(edit.price) });
                setEdit(null);
                await reload();
                setMessage("商品を保存しました");
              });
            }}
          >
            <div className="bar">
              <h2>{edit.id ? "商品の編集" : "商品の追加"}</h2>
              <button
                type="button"
                disabled={busy}
                aria-label="閉じる"
                onClick={() => setEdit(null)}
              >
                ✕
              </button>
            </div>
            <fieldset disabled={busy}>
              <div className="photo">
                {(edit.imageWebp || edit.id) && (
                  <img
                    src={
                      edit.imageWebp
                        ? "data:image/webp;base64," + edit.imageWebp
                        : "/api/image/" + edit.id
                    }
                    alt="商品画像"
                  />
                )}
                <label>
                  商品画像
                  <input
                    type="file"
                    accept="image/jpeg,image/webp,image/png"
                    onChange={(e) => {
                      const file = e.target.files[0];
                      if (file)
                        run(async () => {
                          patch("imageWebp", await encode(file));
                          patch("approval", "pending");
                        });
                    }}
                  />
                </label>
              </div>
              {["商品名", "カテゴリー", "税込価格（円）"].map((s, i) => {
                const k = ["name", "category", "price"][i];
                return (
                  <label key={k}>
                    {s}
                    <input
                      type={i === 2 ? "number" : "text"}
                      required
                      maxLength={120}
                      min={1}
                      max={10000000}
                      value={edit[k]}
                      onChange={(e) => patch(k, e.target.value)}
                    />
                  </label>
                );
              })}
              <label>
                商品説明
                <textarea
                  required
                  rows={4}
                  maxLength={5000}
                  value={edit.description}
                  onChange={(e) => patch("description", e.target.value)}
                />
              </label>
              <label>
                商品・画像の公開承認
                <select
                  value={edit.approval}
                  onChange={(e) => patch("approval", e.target.value)}
                >
                  {Object.entries(labels).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={edit.active}
                  onChange={(e) => patch("active", e.target.checked)}
                />{" "}
                販売中
              </label>
              <p>
                {edit.active && edit.approval === "approved"
                  ? "保存するとストアに公開されます。"
                  : "保存後、この商品は非公開です。"}
              </p>
              {msg}
              <button className="primary">
                {busy ? "処理中…" : "変更を保存"}
              </button>
            </fieldset>
          </form>
        )}
      </dialog>
    </>
  );
}
createRoot(document.querySelector("#root")).render(<App />);
