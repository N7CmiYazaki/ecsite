import { useState, useEffect, useRef } from "react";
import { motion, MotionConfig } from "motion/react";
import {
  Search,
  Heart,
  ShoppingBag,
  ArrowRight,

  ChevronDown,
  Plus,
  Minus,
  X,
  Menu,
  Check,
} from "lucide-react";
import catalog from "../cms/catalog.json";
const cms = import.meta.env.PUBLIC_CMS_URL ?? (import.meta.env.DEV ? "http://127.0.0.1:3000" : "");
const yen = (n) => "¥" + n.toLocaleString("ja-JP");
const demo = catalog.map((p, i) => ({ ...p, id: i + 1 }));
function useSaved(key, init) {
  const [value, set] = useState(init),
    [ready, start] = useState(false);
  useEffect(() => {
    try {
      set(JSON.parse(localStorage.getItem(key)) ?? init);
    } catch {}
    start(true);
  }, []);
  useEffect(() => {
    if (ready)
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {}
  }, [value, ready]);
  return [value, set];
}
export default function Shop() {
  const [loaded, update] = useState(import.meta.env.DEV ? demo : null),
    [live, connect] = useState(false);
  const list = loaded || [];
  const [cart, save] = useSaved("tone-cart", {}),
    [likes, like] = useSaved("tone-likes", []);
  const [panel, open] = useState(""),
    [item, select] = useState(null),
    [cat, filter] = useState("すべて"),
    [query, search] = useState("");
  const [pending, wait] = useState(false),
    [error, warn] = useState(""),
    [order, finish] = useState("");
  const dialog = useRef(null);
  useEffect(() => {
    if (location.protocol === "file:" || import.meta.env.PUBLIC_OFFLINE) return;
    (async () => {
      let preview=false; let page = 1,
        all = [];
      do {
        const r = await fetch(
          cms + "/api/products?depth=1&sort=id&limit=100&page=" + page,
        );
        if (!r.ok) throw Error();
        const data = await r.json(); preview=!!data.preview;
        all.push(
          ...data.docs.map((p) => ({
            ...p,
            photo: p.image?.url
              ? new URL(p.image.url, cms || location.origin).href
              : p.photo || "/hero.webp",
          })),
        );
        page = data.nextPage;
      } while (page);
      update(all);
      connect(!preview);
    })().catch(() => {
      if (!import.meta.env.DEV || import.meta.env.PUBLIC_CMS_URL) {
        update([]);
        warn("商品情報を取得できませんでした");
      }
    });
  }, []);
  useEffect(() => {
    let d = dialog.current;
    if (panel) {
      d.showModal();
      d.scrollTop = 0;
      d.querySelector("input")?.focus();
    } else d.close();
  }, [panel]);
  const rows = list.filter((p) => cart[p.id]),
    total = rows.reduce((n, p) => n + p.price * cart[p.id], 0);
  const categories = ["すべて", ...new Set(list.map((p) => p.category))];
  const visible = list.filter((p) => cat === "すべて" || cat === p.category);
  function change(id, n) {
    save({ ...cart, [id]: Math.min(10, Math.max(0, n)) });
    warn("");
  }
  function details(p) {
    select(p);
    open("商品詳細");
  }
  function favorite(p) {
    const liked = likes.includes(p.id);
    return (
      <button
        className="heart shadow-sm"
        aria-label={p.name + " お気に入り"}
        aria-pressed={liked}
        onClick={() =>
          like(liked ? likes.filter((id) => id !== p.id) : [...likes, p.id])
        }
      >
        <Heart size={19} fill={liked ? "currentColor" : "none"} />
      </button>
    );
  }
  function go(c) {
    filter(c);
    open("");
    document.getElementById("items").scrollIntoView({ behavior: "smooth" });
  }
  async function send() {
    wait(true);
    warn("");
    try {
      const r = await fetch(cms + "/api/test-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          rows.map((p) => ({ id: p.id, price: p.price, qty: cart[p.id] })),
        ),
      });
      if (!r.ok) throw Error();
      finish((await r.json()).id);
      save({});
      open("注文完了");
    } catch {
      warn(
        "注文を送信できませんでした。管理画面で受付状況を確認し、再読み込みしてください。",
      );
    } finally {
      wait(false);
    }
  }
  const matches =
    panel === "お気に入り"
      ? list.filter((p) => likes.includes(p.id))
      : list.filter((p) =>
          (p.name + p.category)
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        );
  return (
    <MotionConfig reducedMotion="user">
      <header>
        <button
          className="mobile"
          aria-label="メニュー"
          onClick={() => open("メニュー")}
        >
          <Menu />
        </button>
        <a href="/" className="logo">
          tone<span>.</span>
        </a>
        <nav>
          <button onClick={() => go("すべて")}>すべての商品</button>
          <button onClick={() => open("カテゴリー")}>
            カテゴリー <ChevronDown size={15} />
          </button>
          <button onClick={() => open("tone. について")}>tone. について</button>
        </nav>
        <aside>
          <button aria-label="検索" onClick={() => open("商品検索")}>
            <Search />
          </button>
          <button aria-label="お気に入り" onClick={() => open("お気に入り")}>
            <Heart />
            {likes.length > 0 && <i />}
          </button>
          <button aria-label="カート" onClick={() => open("カート")}>
            <ShoppingBag />
            <b>{rows.reduce((n, p) => n + cart[p.id], 0)}</b>
          </button>
        </aside>
      </header>
      <main>
        <section className="hero rounded-3xl overflow-hidden">
          <motion.div
            initial={{ opacity: 0.4, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65 }}
          >
            <small>
              <em /> EVERYDAY COLLECTION
            </small>
            <h1>暮らしに、彩りを。</h1>
            <p>日用品からファッション、家電まで。</p>
            <button className="pill" onClick={() => go("すべて")}>
              商品を見る <ArrowRight size={19} />
            </button>
          </motion.div>
        </section>
        <section id="items">
          <div className="flex items-center gap-3 mb-6"><h2>商品一覧</h2><span className="text-stone-500">{visible.length}件</span></div>
          <div className="flex gap-2 flex-wrap mb-7">{categories.map(c=><button key={c} aria-pressed={c===cat} onClick={()=>filter(c)} className={"rounded-full text-sm px-4 py-2 border border-solid transition-colors "+(cat===c?"text-white bg-stone-900 border-stone-900":"bg-white text-stone-800 border-stone-200 hover:bg-stone-100")}>{c}</button>)}</div>
          <div className="grid grid-cols-2 min-[801px]:grid-cols-4 gap-x-4 gap-y-8 lg:gap-x-6">
            {visible.map((p) => (
              <article key={p.id}>
                <button className="card" onClick={() => details(p)}>
                  <img className="rounded-2xl" loading="lazy" src={p.photo} alt={p.name} />
                  <sub>{p.category}</sub>
                  <strong>{p.name}</strong>
                  {yen(p.price)}
                </button>
                {favorite(p)}
              </article>
            ))}
          </div>
          {!visible.length && <p>{error || (loaded ? "販売中の商品はありません。" : "商品を読み込んでいます…")}</p>}
        </section>
      </main>
      <footer>
        <a className="logo" href="/">
          tone<span>.</span>
        </a>
        <button onClick={() => open("ご利用ガイド")}>ご利用ガイド</button>
      </footer>
      <dialog className="sm:rounded-l-3xl"
        ref={dialog}
        aria-label={panel}
        onCancel={(e) => {
          e.preventDefault();
          if (!pending) open("");
        }}
        onClick={(e) => {
          if (e.target === dialog.current && !pending) open("");
        }}
      >
        {panel && (
          <motion.div
            className="inside"
            key={panel}
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
          >
            <div className="bar">
              <h3>{panel}</h3>
              <button
                aria-label="閉じる"
                disabled={pending}
                onClick={() => open("")}
              >
                <X />
              </button>
            </div>
            {["メニュー", "カテゴリー"].includes(panel) && (
              <>
                {categories.map((c) => (
                  <button className="line" key={c} onClick={() => go(c)}>
                    {c}
                    {cat === c ? <Check /> : <ArrowRight />}
                  </button>
                ))}
                {panel === "メニュー" && (
                  <button
                    className="line"
                    onClick={() => open("tone. について")}
                  >
                    tone. について
                  </button>
                )}
              </>
            )}
            {panel === "tone. について" && (
              <>
                <img src="/hero.webp" alt="" />
                <p>
                  tone.
                  は、毎日の暮らしに役立つものを集めたオンラインストアです。バッグや食器、インテリア、家電など、カテゴリーを横断してお気に入りを探せます。
                </p>
                <button className="line" onClick={() => open("ご利用ガイド")}>
                  ご利用ガイド
                  <ArrowRight />
                </button>
              </>
            )}
            {panel === "ご利用ガイド" && (
              <p>
                このストアはデモです。表示価格は税込です。各商品は最大10点までカートに入れられます。テスト注文では代金の請求、発送は行われません。お気に入りとカートはこのブラウザに保存されます。
              </p>
            )}
            {panel === "商品検索" && (
              <input
                type="search"
                placeholder="商品名・カテゴリーで検索"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            )}
            {["商品検索", "お気に入り"].includes(panel) &&
              (matches.length ? (
                matches.map((p) => (
                  <button
                    key={p.id}
                    className="line"
                    onClick={() => details(p)}
                  >
                    <img className="rounded-2xl" loading="lazy" src={p.photo} alt="" />
                    {p.name}　{yen(p.price)}
                    <ArrowRight />
                  </button>
                ))
              ) : (
                <p>
                  {panel === "商品検索"
                    ? "該当する商品はありません。"
                    : "お気に入りの商品はありません。"}
                </p>
              ))}
            {panel === "商品詳細" && (
              <>
                <article>
                  <img className="rounded-2xl" src={item.photo} alt={item.name} />
                  {favorite(item)}
                </article>
                <sub>{item.category}</sub>
                <h2>{item.name}</h2>
                {yen(item.price)}（税込）<p>{item.description}</p>
                <button
                  className="dark"
                  disabled={cart[item.id] >= 10}
                  onClick={() => {
                    change(item.id, (cart[item.id] || 0) + 1);
                    open("カート");
                  }}
                >
                  {cart[item.id] >= 10 ? "上限の10点です" : "カートに入れる"}
                  <ShoppingBag size={19} />
                </button>
              </>
            )}
            {["カート", "注文内容の確認"].includes(panel) &&
              (rows.length ? (
                <>
                  {rows.map((p) => (
                    <div className="line" key={p.id}>
                      <img className="rounded-2xl" loading="lazy" src={p.photo} alt="" />
                      <div>
                        {p.name}
                        <div className="qty">
                          {panel === "カート" && (
                            <button
                              aria-label="減らす"
                              onClick={() => change(p.id, cart[p.id] - 1)}
                            >
                              <Minus size={16} />
                            </button>
                          )}
                          {cart[p.id]}
                          {panel === "カート" && (
                            <button
                              aria-label="増やす"
                              disabled={cart[p.id] >= 10}
                              onClick={() => change(p.id, cart[p.id] + 1)}
                            >
                              <Plus size={16} />
                            </button>
                          )}
                        </div>
                      </div>
                      {yen(p.price * cart[p.id])}
                    </div>
                  ))}
                  <div className="line">
                    合計（税込）<strong>{yen(total)}</strong>
                  </div>
                  <p>
                    {live
                      ? "テスト注文です。請求・発送はありません。"
                      : "プレビュー中です。注文には管理サーバーの接続が必要です。"}
                  </p>
                  {error && <p role="alert">{error}</p>}
                  {panel === "カート" ? (
                    <button
                      className="dark"
                      disabled={!live}
                      onClick={() => open("注文内容の確認")}
                    >
                      注文内容を確認
                      <ArrowRight />
                    </button>
                  ) : (
                    <>
                      <button
                        className="dark"
                        disabled={pending}
                        onClick={send}
                      >
                        {pending ? "送信中…" : "テスト注文を確定"}
                      </button>
                      <button
                        className="line"
                        disabled={pending}
                        onClick={() => open("カート")}
                      >
                        カートに戻る
                      </button>
                    </>
                  )}
                </>
              ) : (
                <p>カートは空です。</p>
              ))}
            {panel === "注文完了" && (
              <p>
                テスト注文 #{order} を受け付けました。請求・発送はありません。
              </p>
            )}
          </motion.div>
        )}
      </dialog>
    </MotionConfig>
  );
}
