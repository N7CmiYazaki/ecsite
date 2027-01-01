import { useEffect, useRef, useState } from "react";

let loading;
function loadStripe() {
  if (window.Stripe) return Promise.resolve(window.Stripe);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://js.stripe.com/basil/stripe.js";
      script.onload = () => window.Stripe ? resolve(window.Stripe) : reject();
      script.onerror = () => reject();
      document.head.appendChild(script);
    }).catch(() => {
      loading = undefined;
      throw Error("Stripe unavailable");
    });
  }
  return loading;
}

export default function EmbeddedCheckout({ session, onComplete, onBack }) {
  const host = useRef(null);
  const [state, setState] = useState("loading");
  const complete = useRef(onComplete);
  complete.current = onComplete;
  useEffect(() => {
    let active = true, instance;
    const timer = setTimeout(() => {
      active = false;
      setState("error");
    }, 30000);
    async function mount() {
      try {
        const Stripe = await loadStripe();
        if (!active) return;
        const stripe = Stripe(session.publishableKey, { locale: "ja" });
        const checkout = await stripe.initEmbeddedCheckout({
          fetchClientSecret: async () => session.clientSecret,
          onComplete: () => { if (active) complete.current(); },
        });
        if (!active) return checkout.destroy();
        instance = checkout;
        checkout.mount(host.current);
        setState("ready");
      } catch {
        if (active) setState("error");
      } finally {
        clearTimeout(timer);
      }
    }
    mount();
    return () => {
      active = false;
      clearTimeout(timer);
      instance?.destroy();
    };
  }, [session]);
  return (
    <>
      <p className="sandboxNote">テスト専用です。架空のメールアドレスとテストカードを使用してください。請求・発送はありません。</p>
      {state === "loading" && <p role="status">決済フォームを読み込んでいます…</p>}
      {state === "error" && <p role="alert">決済フォームを表示できませんでした。注文内容に戻って再度お試しください。</p>}
      <div ref={host} />
      <button className="line" onClick={onBack}>注文内容に戻る</button>
    </>
  );
}
