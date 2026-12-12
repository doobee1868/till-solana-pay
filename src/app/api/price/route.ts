import { NextResponse } from "next/server";

// Live SOL + USDC prices from CoinGecko, server-side only.
// With COINGECKO_API_KEY set (Analyst plan) we call the Pro endpoint;
// without it we fall back to the public endpoint and say so in the payload,
// so the UI can badge the quote honestly instead of faking "live".
export const dynamic = "force-dynamic";

interface CoinPrice {
  usd: number;
  change24h: number | null;
}

async function fetchPrices(): Promise<{
  sol: CoinPrice;
  usdc: CoinPrice;
  source: "coingecko-analyst" | "coingecko-public";
}> {
  const key = process.env.COINGECKO_API_KEY;
  const path =
    "/simple/price?ids=solana,usd-coin&vs_currencies=usd&include_24hr_change=true";
  const url = key
    ? `https://pro-api.coingecko.com/api/v3${path}`
    : `https://api.coingecko.com/api/v3${path}`;
  const res = await fetch(url, {
    headers: key ? { "x-cg-pro-api-key": key, accept: "application/json" } : { accept: "application/json" },
    next: { revalidate: 30 },
  });
  if (!res.ok) throw new Error(`CoinGecko ${res.status}`);
  const j = (await res.json()) as Record<
    string,
    { usd: number; usd_24h_change?: number }
  >;
  if (!j.solana?.usd || !j["usd-coin"]?.usd) throw new Error("CoinGecko: missing prices");
  return {
    sol: { usd: j.solana.usd, change24h: j.solana.usd_24h_change ?? null },
    usdc: { usd: j["usd-coin"].usd, change24h: j["usd-coin"].usd_24h_change ?? null },
    source: key ? "coingecko-analyst" : "coingecko-public",
  };
}

export async function GET() {
  try {
    const prices = await fetchPrices();
    return NextResponse.json({ ...prices, ts: new Date().toISOString() });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "price unavailable" },
      { status: 502 },
    );
  }
}
