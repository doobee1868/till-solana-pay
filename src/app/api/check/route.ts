import { NextRequest, NextResponse } from "next/server";
import { USDC_MINT, isSolanaAddress } from "@/lib/solanapay";

// Read-only settlement check: find a transaction carrying the payment's
// reference key, then measure what actually landed at the recipient.
// No keys, no signing — public RPC only.
export const dynamic = "force-dynamic";

const RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`RPC ${res.status}`);
  const j = (await res.json()) as { result?: T; error?: { message: string } };
  if (j.error) throw new Error(j.error.message);
  return j.result as T;
}

interface SigInfo {
  signature: string;
  err: unknown;
  blockTime: number | null;
  confirmationStatus?: string;
}

interface TxResult {
  meta: {
    err: unknown;
    preBalances: number[];
    postBalances: number[];
    preTokenBalances?: TokenBal[];
    postTokenBalances?: TokenBal[];
  } | null;
  transaction: { message: { accountKeys: { pubkey: string }[] | string[] } };
  blockTime: number | null;
}

interface TokenBal {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { uiAmount: number | null };
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    reference?: string;
    recipient?: string;
    token?: string;
  } | null;
  const reference = body?.reference ?? "";
  const recipient = body?.recipient ?? "";
  const token = body?.token === "USDC" ? "USDC" : "SOL";
  if (!isSolanaAddress(reference) || !isSolanaAddress(recipient)) {
    return NextResponse.json({ error: "bad reference or recipient" }, { status: 400 });
  }
  try {
    const sigs = await rpc<SigInfo[]>("getSignaturesForAddress", [
      reference,
      { limit: 5 },
    ]);
    const good = (sigs ?? []).filter((s) => !s.err);
    if (!good.length) {
      return NextResponse.json({ status: "pending" });
    }
    const sig = good[0];
    const tx = await rpc<TxResult | null>("getTransaction", [
      sig.signature,
      { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 },
    ]);
    if (!tx?.meta || tx.meta.err) return NextResponse.json({ status: "pending" });

    let received: number | null = null;
    if (token === "SOL") {
      const keys = tx.transaction.message.accountKeys.map((k) =>
        typeof k === "string" ? k : k.pubkey,
      );
      const i = keys.indexOf(recipient);
      if (i >= 0) {
        received = (tx.meta.postBalances[i] - tx.meta.preBalances[i]) / 1e9;
      }
    } else {
      const sum = (bals?: TokenBal[]) =>
        (bals ?? [])
          .filter((b) => b.mint === USDC_MINT && b.owner === recipient)
          .reduce((a, b) => a + (b.uiTokenAmount.uiAmount ?? 0), 0);
      received = sum(tx.meta.postTokenBalances) - sum(tx.meta.preTokenBalances);
    }
    // A transaction carrying the reference but paying someone else (or
    // nothing) is not settlement for this request.
    if (received === null || received <= 0) {
      return NextResponse.json({ status: "pending" });
    }
    return NextResponse.json({
      status: "paid",
      signature: sig.signature,
      received,
      token,
      blockTime: tx.blockTime ?? sig.blockTime,
      explorer: `https://explorer.solana.com/tx/${sig.signature}`,
    });
  } catch (e) {
    return NextResponse.json(
      { status: "unknown", error: e instanceof Error ? e.message : "rpc error" },
      { status: 502 },
    );
  }
}
