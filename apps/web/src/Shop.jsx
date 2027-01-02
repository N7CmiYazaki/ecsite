import { policies } from "./policies.js";
import { categoryPath, productPath, metadata, syncHead } from "./metadata.js";
import Gallery from "./Gallery";
import { useState, useEffect, useRef } from "react";
import { AnimatePresence, motion, MotionConfig, useIsPresent } from "motion/react";
import {
  Play,
  Pause,
  Search,
  Heart,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  Link2,
  X,
  Menu,
  Check,
} from "lucide-react";
import catalog from "../catalog.json";
const cms =
  import.meta.env.PUBLIC_CMS_URL ??
  (import.meta.env.DEV ? "http://127.0.0.1:3000" : "");
const yen = (n) => "¥" + n.toLocaleString("ja-JP");
const demo = catalog.map((p, i) => ({ ...p, id: i + 1 }));
const slideMotion = {
  enter: (direction) => ({ x: direction * 100 + "%" }),
  center: { x: "0%" },
  exit: (direction) => ({ x: -direction * 100 + "%" }),
};

function SlidePanel({ direction, children, ...props }) {
  const present = useIsPresent();
  return (
    <motion.div
      {...props}
      inert={!present}
      aria-hidden={!present}
      custom={direction}
      variants={slideMotion}
      initial="enter"
      animate="center"
      exit="exit"
      transition={{ duration: 0.56, ease: [0.32, 0, 0.16, 1] }}
    >
      {children}
    </motion.div>
  );
}

function useSaved(key, init) {
  const [value, set] = useState(init),
    [ready, start] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(saved)) set(saved.filter(Number.isSafeInteger));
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
  const [loaded, update] = useState(import.meta.env.DEV ? demo : null);
  const list = loaded || [];
  const [likes, like] = useSaved("tone-likes", []);
  const [panel, open] = useState(""),
    [pid, select] = useState(null),
    [sort, sortBy] = useState("おすすめ順"),
    [[slide, direction], setSlide] = useState([0, 1]),
    [retry, reload] = useState(0),
    [loadError, setLoadError] = useState(false),
    [copied, setCopied] = useState(false),
    [cat, filter] = useState("すべて"),
    [query, search] = useState("");
  const [photoIndex, setPhotoIndex] = useState(0);
  useEffect(() => setPhotoIndex(0), [pid]);
  const dialog = useRef(null);
  const item = list.find((p) => p.id === pid);
  const pathFor = productPath;
  const [routed, setRouted] = useState(false);
  const group = cat === "すべて" ? null : cat;
  function crumbs(product) {
    const category = product?.category || group;
    return (
      <nav className="crumbs" aria-label="パンくず">
        <a href="/">ホーム</a>
        <ChevronRight size={14} />
        {product ? (
          <>
            <a href={categoryPath(category)}>{category}</a>
            <ChevronRight size={14} />
            <span aria-current="page">{product.name}</span>
          </>
        ) : (
          <span aria-current="page">{category}</span>
        )}
      </nav>
    );
  }
  useEffect(() => {
    function sync() {
      const q = new URLSearchParams(location.search);
      filter(q.has("product") ? "すべて" : q.get("category") || "すべて");
      setRouted(true);
      select(
        Number(new URLSearchParams(location.search).get("product")) || null,
      );
      open("");
      setCopied(false);
    }
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  useEffect(() => {
    if (!routed || !loaded || (pid && !item)) return;
    syncHead(
      metadata(
        location.origin,
        item,
        group,
        list.find((p) => p.category === group)?.photo,
      ),
    );
    const active = document.querySelector(".chips [aria-pressed=true]");
    if (active) {
      const box = active.parentElement;
      box.scrollLeft +=
        active.getBoundingClientRect().left -
        box.getBoundingClientRect().left -
        (box.clientWidth - active.clientWidth) / 2;
    }
  }, [routed, loaded, item, group, pid]);
  const slides = [
    [
      "EVERYDAY COLLECTION",
      "暮らしに、彩りを。",
      "日用品からファッション、家電まで。",
      "すべて",
    ],
    ...["インテリア", "オーディオ"].flatMap((c) => {
      const photo = list.find((p) => p.category === c)?.photo;
      return photo
        ? [
            [
              ...(c === "インテリア"
                ? [
                    "HOME & LIVING",
                    "くつろぎの灯り。",
                    "お部屋を彩るインテリアを探す。",
                  ]
                : [
                    "AUDIO COLLECTION",
                    "音のある暮らし。",
                    "お気に入りの音楽を、もっと身近に。",
                  ]),
              c,
              photo,
            ],
          ]
        : [];
    }),
  ];
  const [paused, setPaused] = useState(false);
  const [reading, setReading] = useState(false);
  const [hovering, setHovering] = useState(false);
  const count = slides.length;
  function move(offset) {
    setSlide(([i]) => [(i + offset + count) % count, offset]);
  }
  const onHome = routed && !pid && !group;
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPaused(reduce.matches);
    update();
    reduce.addEventListener("change", update);
    return () => reduce.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!onHome) {
      setReading(false);
      setHovering(false);
      return;
    }
    if (count < 2 || panel || paused || reading || hovering) return;
    let timer;
    const schedule = () => {
      clearTimeout(timer);
      if (!document.hidden)
        timer = setTimeout(() => move(1), 5000);
    };
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [onHome, count, panel, paused, reading, hovering, slide]);
  const banner = slides[slide] || slides[0];
  function preview(offset) {
    if (count < 3) return null;
    const index = (slide + offset + count) % count;
    const entry = slides[index];
    return (
      <button
        className="featurePreview"
        aria-label={(entry[4] ? entry[3] : "日用品") + "の特集を表示"}
        onClick={() => move(offset)}
      >
        <AnimatePresence initial={false} custom={direction}>
          <SlidePanel key={index} direction={direction} className="previewPanel" data-scene={!entry[4]}>
            <img src={entry[4] || "/hero.webp"} alt="" />
            <span>
              {offset < 0 && <ArrowLeft size={16} />}
              {entry[4] ? entry[3] : "日用品"}
              {offset > 0 && <ArrowRight size={16} />}
            </span>
          </SlidePanel>
        </AnimatePresence>
      </button>
    );
  }
  const featured = list.find((p) => p.category === "バッグ") || list[0];
  const info = {
    "配送・返品":
      "現在は商品のご紹介のみで、ご注文やご予約は受け付けていません。送料・お届け時期・返品条件は未定です。",
  };
  useEffect(() => {
    if (location.protocol === "file:" || import.meta.env.PUBLIC_OFFLINE) return;
    (async () => {
      let page = 1,
        all = [];
      do {
        const r = await fetch(
          cms + "/api/products?depth=1&sort=id&limit=100&page=" + page,
        );
        if (!r.ok) throw Error();
        const data = await r.json();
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
    })().catch(() => {
      if (!import.meta.env.DEV || import.meta.env.PUBLIC_CMS_URL) {
        setLoadError(true);
        update([]);
      }
    });
  }, [retry]);
  useEffect(() => {
    let d = dialog.current;
    if (panel) {
      d.showModal();
      d.scrollTop = 0;
      d.querySelector("input")?.focus();
    } else d.close();
  }, [panel]);
  const categories = ["すべて", ...new Set(list.map((p) => p.category))];
  const visible = list.filter((p) => cat === "すべて" || cat === p.category);
  if (sort === "価格の安い順") visible.sort((a, b) => a.price - b.price);
  if (sort === "価格の高い順") visible.sort((a, b) => b.price - a.price);
  if (sort === "新着順") visible.sort((a, b) => b.id - a.id);
  function grid(products) {
    return (
      <div className="grid grid-cols-2 min-[801px]:grid-cols-4 gap-x-4 gap-y-8 lg:gap-x-6">
        {products.map((p) => (
          <article key={p.id} className="product">
            <a
              className="card"
              href={pathFor(p.id)}
              onClick={(e) => {
                if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
                  e.preventDefault();
                  details(p);
                }
              }}
            >
              <img
                className="rounded-2xl"
                loading="lazy"
                src={p.photo}
                alt={p.name}
              />
              <span className="kind">{p.category}</span>
              <strong>{p.name}</strong>
              <span className="price">
                <span>参考価格 </span>{yen(p.price)} <span>税込</span>
              </span>
            </a>
            {favorite(p)}
          </article>
        ))}
      </div>
    );
  }
  function details(p) {
    history.pushState({ fromStore: true }, "", pathFor(p.id));
    filter("すべて");
    open("");
    select(p.id);
    setCopied(false);
    window.scrollTo(0, 0);
  }
  function toggleLike(id) {
    like(current => current.includes(id) ? current.filter(n => n !== id) : [...current, id]);
  }
  function favorite(p) {
    const liked = likes.includes(p.id);
    return (
      <button
        className="heart shadow-sm"
        aria-label={p.name + " お気に入り"}
        aria-pressed={liked}
        onClick={() => toggleLike(p.id)}
      >
        <Heart size={19} fill={liked ? "currentColor" : "none"} />
      </button>
    );
  }
  function chooseCategory(c) {
    if (c !== cat) {
      history.pushState({}, "", categoryPath(c));
      filter(c);
    }
    requestAnimationFrame(() =>
      document
        .getElementById("items")
        ?.scrollIntoView({ block: "start", behavior: "instant" }),
    );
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
      <div className="catalogNotice">
        <strong>販売準備中</strong><span>現在は商品をご覧いただけます。ご注文・ご予約は受け付けていません。</span>
      </div>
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
          <a href="/#items">すべての商品</a>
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
        </aside>
      </header>
      <main>
        {loadError ? (
          <div className="notice" role="alert">
            商品情報を取得できませんでした。
            <button
              className="pill"
              onClick={() => {
                update(null);
                setLoadError(false);
                reload(retry + 1);
              }}
            >
              再読み込み
            </button>
          </div>
        ) : pid ? (
          !loaded ? (
            <div className="skeleton detailLoad" />
          ) : !item ? (
            <div className="notice">
              この商品は現在表示できません。<a href="/">商品一覧へ戻る</a>
            </div>
          ) : (
            <section className="detail">
              {crumbs(item)}
              <div className="split">
                <Gallery
                  item={item}
                  index={photoIndex}
                  setIndex={setPhotoIndex}
                  onZoom={() => open("画像を拡大")}
                >
                  {favorite(item)}
                </Gallery>
                <div className="summary">
                  <h1>{item.name}</h1>
                  <div className="price">
                    <span>参考価格 </span>{yen(item.price)} <span>税込</span>
                  </div>
                  <p>{item.description}</p>
                  <button className="dark" aria-pressed={likes.includes(item.id)}
                    onClick={() => toggleLike(item.id)}>
                    <Heart size={19} fill={likes.includes(item.id) ? "currentColor" : "none"} />
                    {likes.includes(item.id) ? "お気に入りに保存済み" : "お気に入りに追加"}
                  </button>
                  <button
                    className="share"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(location.href);
                        setCopied(true);
                      } catch {
                        open("商品リンク");
                      }
                    }}
                  >
                    <Link2 size={17} />
                    {copied ? "リンクをコピーしました" : "商品リンクをコピー"}
                  </button>
                  <button className="line" onClick={() => open("配送・返品")}>
                    配送・返品
                    <ChevronRight size={16} />
                  </button>
                  <a className="line" href="/tokushoho/">
                    {policies.tokushoho.title}
                    <ChevronRight size={16} />
                  </a>
                  <p className="hint">
                    販売準備中です。掲載内容・価格は変更になる場合があります。
                  </p>
                </div>
              </div>
              {list.length > 1 && (
                <>
                  <h2>こちらもおすすめ</h2>
                  {grid(
                    list
                      .filter((p) => p.id !== pid)
                      .sort(
                        (a, b) =>
                          Number(b.category === item.category) -
                          Number(a.category === item.category),
                      )
                      .slice(0, 4),
                  )}
                </>
              )}
            </section>
          )
        ) : (
          <>
            {!group && (
              <section
                aria-label="特集"
                aria-roledescription="カルーセル"
                onPointerEnter={(e) => e.pointerType === "mouse" && setHovering(true)}
                onPointerLeave={() => setHovering(false)}
                className="featureRail"
              >
                {preview(-1)}
                <div className="hero rounded-3xl overflow-hidden">
                  <AnimatePresence initial={false} custom={direction}>
                    <SlidePanel
                      key={slide}
                      direction={direction}
                      className={banner[4] ? "heroPanel feature" : "heroPanel"}
                      data-category={banner[3]}
                    >
                      {routed && (
                        <img
                          key={banner[0]}
                          className={banner[4] ? "featurePic" : "heroScene"}
                          src={banner[4] || "/hero.webp"}
                          alt={
                            banner[4]
                              ? banner[3] +
                                "特集　" +
                                (list.find((p) => p.photo === banner[4])?.name || "")
                              : "トートバッグ、ヘッドホン、マグカップのある風景"
                          }
                          fetchPriority="high"
                        />
                      )}
                      <div
                        className="copy"
                        onFocus={() => setReading(true)}
                        onBlur={() => setReading(false)}
                      >
                        <small>
                          <em />
                          {banner[0]}
                        </small>
                        <h1>{banner[1]}</h1>
                        <p>{banner[2]}</p>
                        {slide ? (
                          <a className="pill" href={categoryPath(banner[3])}>
                            {banner[3]}特集を見る
                            <ArrowRight size={19} />
                          </a>
                        ) : featured ? (
                          <a className="pill" href={pathFor(featured.id)}>
                            注目の一品を見る
                            <ArrowRight size={19} />
                          </a>
                        ) : (
                          <span className="ctaSpace" />
                        )}
                      </div>
                    </SlidePanel>
                  </AnimatePresence>
                  {slides.length > 1 && (
                    <div className="switch">
                      <button
                        aria-label={paused ? "自動再生を開始" : "自動再生を停止"}
                        onClick={() => {
                          if (paused) setHovering(false);
                          setPaused(!paused);
                        }}
                      >
                        {paused ? <Play size={16} /> : <Pause size={16} />}
                      </button>
                      <button
                        aria-label="前の特集"
                        onClick={() =>
                          move(-1)
                        }
                      >
                        <ChevronLeft size={18} />
                      </button>
                      <span aria-live={paused ? "polite" : "off"}>
                        0{slide + 1}　/　0{slides.length}
                      </span>
                      <button
                        aria-label="次の特集"
                        onClick={() => move(1)}
                      >
                        <ChevronRight size={18} />
                      </button>
                    </div>
                  )}
                </div>
                {preview(1)}
              </section>
            )}
            <section id="items" className={group ? "categoryPage" : ""}>
              {group && crumbs()}
              <div className="heading">
                {group ? <h1>{group}</h1> : <h2>商品一覧</h2>}
                {loaded && <span>{visible.length}件</span>}
                <label className="sort">
                  <ArrowUpDown size={16} />
                  <select
                    aria-label="並べ替え"
                    value={sort}
                    onChange={(e) => sortBy(e.target.value)}
                  >
                    {[
                      "おすすめ順",
                      "新着順",
                      "価格の安い順",
                      "価格の高い順",
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  <ChevronDown size={15} />
                </label>
              </div>
              <div className="chips">
                {categories.map((c) => (
                  <button
                    key={c}
                    aria-pressed={c === cat}
                    onClick={() => chooseCategory(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
              {!loaded ? (
                <div
                  className="grid grid-cols-2 min-[801px]:grid-cols-4 gap-5"
                  role="status"
                  aria-label="商品を読み込み中"
                >
                  {Array.from({ length: 8 }, (_, i) => (
                    <div className="skeleton" key={i} />
                  ))}
                </div>
              ) : visible.length ? (
                grid(visible)
              ) : (
                <p>現在、公開中の商品はありません。</p>
              )}
            </section>
          </>
        )}
      </main>
      <footer>
        <div>
          <a className="logo" href="/">
            tone<span>.</span>
          </a>
          <p>商品カタログ ・ 販売準備中</p>
        </div>
        <div>
          <h3>ご案内</h3>
          {["ご利用ガイド", "配送・返品"].map((x) => (
            <button key={x} onClick={() => open(x)}>
              {x}
            </button>
          ))}
        </div>
        <div>
          <h3>ストア情報</h3>
          <button onClick={() => open("tone. について")}>tone. について</button>
          {Object.entries(policies).map(([key, page]) => (
            <a key={key} href={"/" + key + "/"}>{page.title}</a>
          ))}
        </div>
      </footer>
      <dialog
        className={panel === "画像を拡大" ? "lightbox" : "sm:rounded-l-3xl"}
        ref={dialog}
        aria-label={panel}
        onCancel={(e) => {
          e.preventDefault();
          open("");
        }}
        onClick={(e) => {
          if (e.target === dialog.current) open("");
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
                onClick={() => open("")}
              >
                <X />
              </button>
            </div>
            {["メニュー", "カテゴリー"].includes(panel) && (
              <>
                {categories.map((c) => (
                  <a
                    className="line"
                    key={c}
                    href={categoryPath(c)}
                    onClick={() => open("")}
                  >
                    {c}
                    {(item?.category || cat) === c ? <Check /> : <ArrowRight />}
                  </a>
                ))}
                {panel === "メニュー" && (
                  <button className="line" onClick={() => open("お気に入り")}>
                    お気に入り
                    <Heart size={18} />
                  </button>
                )}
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
                  は、毎日の暮らしに役立つものを集めた商品カタログです。バッグや食器、インテリア、家電など、カテゴリーを横断してお気に入りを探せます。
                </p>
              </>
            )}
            {panel === "ご利用ガイド" && (
              <p>
                写真や商品名を選ぶと詳細が開きます。気になる商品はハートを押して、このブラウザのお気に入りに保存できます。掲載価格は税込の参考価格です。販売開始日は未定です。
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
                    <img
                      className="rounded-2xl"
                      loading="lazy"
                      src={p.photo}
                      alt=""
                    />
                    {p.name}　参考価格 {yen(p.price)}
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
            {info[panel] && <p>{info[panel]}</p>}
            {panel === "商品リンク" && (
              <input
                readOnly
                value={location.href}
                onFocus={(e) => e.target.select()}
              />
            )}
            {panel === "画像を拡大" && item && (
              <Gallery
                item={item}
                index={photoIndex}
                setIndex={setPhotoIndex}
              />
            )}
          </motion.div>
        )}
      </dialog>
    </MotionConfig>
  );
}
