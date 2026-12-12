# Till — charge in dollars, get paid in SOL

Freelancers and small sellers think in dollars. Their customers hold SOL.
Till bridges the two: enter a dollar amount and your Solana address, and Till
prices a **Solana Pay** payment request from live **CoinGecko** data, locks the
quote for a few minutes, shows a QR code any Solana wallet can scan, and then
watches the chain until the payment actually lands in your wallet.

Built for the CoinGecko × Superteam "Long Tail" hackathon (Consumer Apps track).

## What it does

- **Dollar-first quoting** — type $25, pick SOL or USDC. The server fetches the
  live price from CoinGecko (Analyst/Pro endpoint when a key is configured,
  public endpoint otherwise, and the UI badges which one priced your quote).
  Amounts round *up* at 6 decimal places so the till never under-collects.
- **Price-lock countdown** — quotes expire after 5, 15, or 60 minutes. An
  expired quote is flagged in the UI; re-quoting mints a fresh request.
- **Standard Solana Pay requests** — `solana:` transfer URLs with amount,
  SPL-token mint for USDC, label, message, and a unique 32-byte reference key
  per request, rendered as a QR code plus copyable URL and shareable link
  (`?r=…&usd=…&token=…` pre-fills the form for a customer or a second device).
- **On-chain settlement checking** — Till polls a Solana RPC for transactions
  carrying the request's reference, then measures the recipient's actual
  balance change (lamports for SOL, token-account delta for USDC) before it
  says "Paid ✓", with a Solana Explorer link as the receipt. A transaction
  that carries the reference but pays someone else does not count.
- **Read-only and non-custodial** — no keys, no seed phrases, no accounts, no
  custody. Funds move wallet-to-wallet; Till only prices and verifies.

## How CoinGecko API is used

CoinGecko is the pricing core, not decoration: every quote is
`USD ÷ live CoinGecko price` for SOL (`solana`) or USDC (`usd-coin`), fetched
server-side from `/simple/price` with 24h change shown next to the quote so a
seller can see if the market is moving under them. With `COINGECKO_API_KEY`
set, calls go to `pro-api.coingecko.com` with the `x-cg-pro-api-key` header
(Analyst plan); the key never reaches the browser. Responses are cached for
30 seconds. Every screen showing prices carries "Data by CoinGecko API".

## How Solana is used

Solana Pay transfer requests (the `solana:` URL scheme), a per-request
reference key for payment tracking, and JSON-RPC (`getSignaturesForAddress`,
`getTransaction`) against mainnet to verify settlement and compute the amount
received. USDC requests carry the official USDC mint
(`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`) as `spl-token`.

## Run it

```bash
npm install
cp .env.example .env.local   # add COINGECKO_API_KEY for the Analyst feed
npm run build && npm start
```

Without a key it still works on CoinGecko's public endpoint (rate-limited,
and badged as such). `SOLANA_RPC_URL` can point at your own RPC; the default
is the public mainnet endpoint.

## Honest limits

- The price lock is a quote window, not an on-chain guarantee. If SOL moves
  after expiry, re-quote before accepting payment.
- Settlement polling uses a public RPC and can lag a few seconds; a payment
  that never appears is shown as still waiting, never as paid.
- USDC payers need USDC plus a little SOL for network fees.
- Till does not convert or off-ramp; the seller receives SOL/USDC and decides
  what to do with it.
