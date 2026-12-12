"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  PayToken,
  fmtUsd,
  isSolanaAddress,
  newReference,
  quoteAmount,
  shortAddr,
  solanaPayUrl,
} from "@/lib/solanapay";

interface Prices {
  sol: { usd: number; change24h: number | null };
  usdc: { usd: number; change24h: number | null };
  source: string;
  ts: string;
}

interface Quote {
  amount: string;
  priceUsd: number;
  reference: string;
  expiresAt: number;
  token: PayToken;
  usd: number;
  recipient: string;
}

type PayState =
  | { kind: "idle" }
  | { kind: "waiting" }
  | { kind: "paid"; received: number | null; explorer: string }
  | { kind: "unknown"; error: string };

export default function Home() {
  const [recipient, setRecipient] = useState("");
  const [usd, setUsd] = useState("25");
  const [token, setToken] = useState<PayToken>("SOL");
  const [label, setLabel] = useState("");
  const [message, setMessage] = useState("");
  const [lockMins, setLockMins] = useState(15);
  const [prices, setPrices] = useState<Prices | null>(null);
  const [priceErr, setPriceErr] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [qr, setQr] = useState("");
  const [now, setNow] = useState(Date.now());
  const [pay, setPay] = useState<PayState>({ kind: "idle" });
  const [copied, setCopied] = useState("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadPrices = useCallback(async () => {
    try {
      const r = await fetch("/api/price", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "price unavailable");
      setPrices(j as Prices);
      setPriceErr("");
      return j as Prices;
    } catch (e) {
      setPriceErr(e instanceof Error ? e.message : "price unavailable");
      return null;
    }
  }, []);

  useEffect(() => {
    loadPrices();
    const t = setInterval(() => setNow(Date.now()), 1000);
    // Restore a shared payment link: ?r=&usd=&token=&label=&msg=
    const q = new URLSearchParams(window.location.search);
    if (q.get("r")) setRecipient(q.get("r")!);
    if (q.get("usd")) setUsd(q.get("usd")!);
    if (q.get("token") === "USDC") setToken("USDC");
    if (q.get("label")) setLabel(q.get("label")!);
    if (q.get("msg")) setMessage(q.get("msg")!);
    return () => clearInterval(t);
  }, [loadPrices]);

  const usdNum = Number(usd);
  const recipientOk = isSolanaAddress(recipient);
  const formErr = !recipient
    ? ""
    : !recipientOk
      ? "That does not look like a Solana address (32–44 base58 characters)."
      : !(usdNum > 0)
        ? "Enter a dollar amount above zero."
        : "";

  const makeQuote = useCallback(async () => {
    const p = (await loadPrices()) ?? prices;
    if (!p || !recipientOk || !(usdNum > 0)) return;
    const priceUsd = token === "SOL" ? p.sol.usd : p.usdc.usd;
    setQuote({
      amount: quoteAmount(usdNum, priceUsd),
      priceUsd,
      reference: newReference(),
      expiresAt: Date.now() + lockMins * 60_000,
      token,
      usd: usdNum,
      recipient: recipient.trim(),
    });
    setPay({ kind: "waiting" });
  }, [loadPrices, prices, recipientOk, recipient, token, usdNum, lockMins]);

  const payUrl = useMemo(
    () =>
      quote
        ? solanaPayUrl({
            recipient: quote.recipient,
            amount: quote.amount,
            token: quote.token,
            reference: quote.reference,
            label: label || undefined,
            message: message || undefined,
          })
        : "",
    [quote, label, message],
  );

  useEffect(() => {
    if (!payUrl) return;
    QRCode.toDataURL(payUrl, { width: 456, margin: 1 }).then(setQr).catch(() => setQr(""));
  }, [payUrl]);

  // Poll settlement while a quote is live.
  useEffect(() => {
    if (!quote || pay.kind !== "waiting") return;
    const check = async () => {
      try {
        const r = await fetch("/api/check", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            reference: quote.reference,
            recipient: quote.recipient,
            token: quote.token,
          }),
        });
        const j = await r.json();
        if (j.status === "paid") {
          setPay({ kind: "paid", received: j.received, explorer: j.explorer });
        }
      } catch {
        /* keep polling; RPC hiccups are not a verdict */
      }
    };
    check();
    pollRef.current = setInterval(check, 8000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [quote, pay.kind]);

  const shareLink = useMemo(() => {
    if (typeof window === "undefined") return "";
    const q = new URLSearchParams({
      r: recipient.trim(),
      usd,
      token,
      ...(label ? { label } : {}),
      ...(message ? { msg: message } : {}),
    });
    return `${window.location.origin}${window.location.pathname}?${q}`;
  }, [recipient, usd, token, label, message]);

  const copy = async (text: string, what: string) => {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopied(what);
    setTimeout(() => setCopied(""), 1800);
  };

  const secsLeft = quote ? Math.max(0, Math.floor((quote.expiresAt - now) / 1000)) : 0;
  const expired = quote !== null && secsLeft === 0 && pay.kind !== "paid";
  const live = prices ? (token === "SOL" ? prices.sol : prices.usdc) : null;

  return (
    <main>
      <section className="hero">
        <h1>
          Charge in dollars.
          <br />
          Get paid in <em>SOL</em>.
        </h1>
        <p>
          Till prices a Solana Pay request from live CoinGecko data, locks the quote while
          your customer pays, and watches the chain until the money lands. Built for
          freelancers, stalls, and anyone who thinks in dollars but settles on Solana.
        </p>
      </section>

      <div className="grid">
        <section className="card">
          <h2>New payment request</h2>
          <label htmlFor="recipient">Your Solana wallet address</label>
          <input
            id="recipient"
            placeholder="e.g. 7xKz…9fQp (paste your receive address)"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            spellCheck={false}
          />
          <div className="row">
            <div>
              <label htmlFor="usd">Amount (USD)</label>
              <input
                id="usd"
                inputMode="decimal"
                value={usd}
                onChange={(e) => setUsd(e.target.value)}
              />
            </div>
            <div>
              <label>Get paid in</label>
              <div className="seg">
                {(["SOL", "USDC"] as PayToken[]).map((t) => (
                  <button
                    key={t}
                    className={token === t ? "on" : ""}
                    onClick={() => setToken(t)}
                    type="button"
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="row">
            <div>
              <label htmlFor="label">Shop / your name (optional)</label>
              <input id="label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Maya's Bakery" />
            </div>
            <div>
              <label htmlFor="lock">Price lock</label>
              <select id="lock" value={lockMins} onChange={(e) => setLockMins(Number(e.target.value))}>
                <option value={5}>5 minutes</option>
                <option value={15}>15 minutes</option>
                <option value={60}>1 hour</option>
              </select>
            </div>
          </div>
          <label htmlFor="msg">Note for the payer (optional)</label>
          <input id="msg" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Two coffees and a croissant" />
          {formErr && <p className="err">{formErr}</p>}
          {priceErr && <p className="err">CoinGecko price unavailable right now ({priceErr}). Try again in a moment.</p>}
          <div className="btns" style={{ justifyContent: "flex-start", marginTop: 18 }}>
            <button className="act" onClick={makeQuote} disabled={!recipientOk || !(usdNum > 0)}>
              {quote ? "Re-quote at live price" : "Create payment request"}
            </button>
            {recipientOk && (
              <button className="ghost" onClick={() => copy(shareLink, "link")}>
                {copied === "link" ? "Link copied" : "Copy shareable link"}
              </button>
            )}
          </div>
          {live && (
            <p className="note">
              {token} is {fmtUsd(live.usd)}
              {live.change24h !== null && (
                <>
                  {" "}
                  <span className={live.change24h >= 0 ? "up" : "down"}>
                    {live.change24h >= 0 ? "▲" : "▼"} {Math.abs(live.change24h).toFixed(2)}% in 24h
                  </span>
                </>
              )}{" "}
              — Data by CoinGecko API
              {prices?.source === "coingecko-public" ? " (public endpoint; add an Analyst key for the Pro feed)" : ""}.
            </p>
          )}
        </section>

        <section className="card">
          <h2>Payment</h2>
          {!quote ? (
            <p className="note" style={{ marginTop: 0 }}>
              Your QR code appears here. The payer scans it with any Solana wallet
              (Phantom, Solflare, Backpack…), sees the exact amount, and approves —
              funds move straight to your wallet. Till never holds them.
            </p>
          ) : (
            <>
              <div className="quote">
                <div className="amt">
                  {quote.amount} <small>{quote.token}</small>
                </div>
                <div className="sub">
                  for {fmtUsd(quote.usd)} at {fmtUsd(quote.priceUsd)}/{quote.token} · to{" "}
                  {shortAddr(quote.recipient)}
                </div>
              </div>
              <div className={`lock${expired ? " expired" : ""}`}>
                <span>{expired ? "Quote expired — re-quote before accepting" : "Price locked for"}</span>
                <span className="t">
                  {Math.floor(secsLeft / 60)}:{String(secsLeft % 60).padStart(2, "0")}
                </span>
              </div>
              <div className="qrbox">
                {qr && <img src={qr} alt="Solana Pay QR code" />}
                <div className="btns">
                  <a className="act" href={payUrl}>
                    Open in wallet
                  </a>
                  <button className="ghost" onClick={() => copy(payUrl, "pay")}>
                    {copied === "pay" ? "Copied" : "Copy payment URL"}
                  </button>
                </div>
                <div className="mono">{payUrl}</div>
              </div>
              {pay.kind === "waiting" && (
                <p className="status">
                  <span className="pulse" />
                  Watching Solana for this payment…
                </p>
              )}
              {pay.kind === "paid" && (
                <p className="status paid">
                  Paid ✓ {pay.received !== null ? `${pay.received} ${quote.token} received. ` : ""}
                  <a href={pay.explorer} target="_blank" rel="noreferrer">
                    View on Solana Explorer
                  </a>
                </p>
              )}
            </>
          )}
        </section>
      </div>

      <div className="steps">
        <section className="card">
          <div className="n">1</div>
          <h2>Price it in dollars</h2>
          <p>
            You think in dollars; CoinGecko&apos;s live SOL and USDC prices do the
            conversion, rounded so you never under-collect by a fraction of a cent.
          </p>
        </section>
        <section className="card">
          <div className="n">2</div>
          <h2>Show the QR</h2>
          <p>
            The request is a standard Solana Pay URL with a unique reference key, so it
            works in every major wallet and each payment is individually trackable.
          </p>
        </section>
        <section className="card">
          <div className="n">3</div>
          <h2>Till confirms</h2>
          <p>
            Till polls the chain for that reference and measures what actually landed in
            your wallet — no screenshots, no &ldquo;trust me, I sent it&rdquo;.
          </p>
        </section>
      </div>

      <p className="note">
        Honest limits: the lock is a quote window, not an on-chain guarantee — if SOL moves
        after expiry, re-quote. Settlement checking uses a public RPC and can lag a few
        seconds. USDC requests need the payer&apos;s wallet to hold USDC and a little SOL
        for fees.
      </p>
    </main>
  );
}
