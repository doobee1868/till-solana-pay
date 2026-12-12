// Solana Pay transfer-request helpers (https://docs.solanapay.com/spec).
// Till never touches keys: it builds a payment URL a wallet signs, and
// verifies settlement read-only through a public RPC.

export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export type PayToken = "SOL" | "USDC";

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function isSolanaAddress(s: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s.trim());
}

/** A fresh 32-byte reference key, base58-encoded, per the Solana Pay spec. */
export function newReference(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  let out = "";
  while (n > 0n) {
    out = B58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = "1" + out;
  }
  return out;
}

export interface PaymentRequest {
  recipient: string;
  /** Token amount as a decimal string, exactly as quoted. */
  amount: string;
  token: PayToken;
  reference: string;
  label?: string;
  message?: string;
}

export function solanaPayUrl(r: PaymentRequest): string {
  const p = new URLSearchParams();
  p.set("amount", r.amount);
  if (r.token === "USDC") p.set("spl-token", USDC_MINT);
  p.set("reference", r.reference);
  if (r.label) p.set("label", r.label);
  if (r.message) p.set("message", r.message);
  return `solana:${r.recipient}?${p.toString()}`;
}

/** USD -> token amount string, rounded up at 6dp so the till never under-collects. */
export function quoteAmount(usd: number, priceUsd: number): string {
  const raw = usd / priceUsd;
  const up = Math.ceil(raw * 1e6) / 1e6;
  return up.toFixed(6).replace(/\.?0+$/, "");
}

export function fmtUsd(n: number): string {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: n < 1 ? 4 : 2,
  });
}

export function shortAddr(a: string): string {
  return a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a;
}
