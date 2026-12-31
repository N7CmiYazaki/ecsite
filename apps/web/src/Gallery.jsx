import { useRef, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ZoomIn } from "lucide-react";

export default function Gallery({ item, index, setIndex, onZoom, children }) {
  const count = item.imageCount || 1;
  const current = index < count ? index : 0;
  const src = (i) => (i ? item.photo + "/" + i : item.photo);
  const move = (by) => setIndex((current + by + count) % count);
  const start = useRef(null),
    swiped = useRef(false);
  const [magnified, magnify] = useState(false);
  const lightbox = !onZoom;
  useEffect(() => {
    magnify(false);
  }, [index]);
  useEffect(() => {
    if (count === 1) return;
    function keys(e) {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        !!document.querySelector("dialog[open]") !== lightbox
      )
        return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        move(e.key === "ArrowRight" ? 1 : -1);
      }
    }
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, [current, count, lightbox]);
  return (
    <div className="gallery" aria-label="商品画像" role="group">
      <div className="stage">
        <button
          className={"zoom" + (magnified ? " magnified" : "")}
          aria-label={magnified ? "商品画像を縮小" : "商品画像を拡大"}
          onTouchStart={(e) => {
            start.current = e.touches.length === 1 ? e.touches[0] : null;
            swiped.current = false;
          }}
          onTouchEnd={(e) => {
            const p = start.current,
              q = e.changedTouches[0];
            start.current = null;
            if (!p || magnified || count === 1) return;
            const dx = q.clientX - p.clientX,
              dy = q.clientY - p.clientY;
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              swiped.current = true;
              move(dx < 0 ? 1 : -1);
            }
          }}
          onClick={(e) => {
            if (e.detail && swiped.current) {
              swiped.current = false;
              return;
            }
            if (onZoom) onZoom();
            else magnify(!magnified);
          }}
        >
          <img
            key={src(current)}
            src={src(current)}
            alt={item.name + "（" + (current + 1) + "枚目）"}
            draggable={false}
          />
          {!magnified && <ZoomIn />}
        </button>
        {children}
        {count > 1 && (
          <>
            <button
              className="prev"
              aria-label="前の画像"
              onClick={() => move(-1)}
            >
              <ChevronLeft size={20} />
            </button>
            <button
              className="next"
              aria-label="次の画像"
              onClick={() => move(1)}
            >
              <ChevronRight size={20} />
            </button>
            <span className="counter" aria-live="polite">
              {current + 1} / {count}
            </span>
          </>
        )}
      </div>
      {count > 1 && (
        <div className="thumbs">
          {Array.from({ length: count }, (_, i) => (
            <button
              key={i}
              aria-label={i + 1 + "枚目を表示"}
              aria-pressed={current === i}
              onClick={() => setIndex(i)}
            >
              <img src={src(i)} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
