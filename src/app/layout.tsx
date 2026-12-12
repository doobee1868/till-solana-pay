import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Till — charge in dollars, get paid in SOL",
  description:
    "Till turns a dollar amount into a Solana Pay payment request priced live by CoinGecko, with a QR code, a price-lock countdown, and on-chain settlement checking. No keys, no custody, no account.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="wrap">
          <header className="top">
            <a className="logo" href="/">
              Till<span>.</span>
            </a>
            <span className="badge">Solana Pay, priced in dollars</span>
          </header>
          {children}
          <footer>
            Data by{" "}
            <a href="https://www.coingecko.com" target="_blank" rel="noreferrer">
              CoinGecko API
            </a>
            . Till is read-only: it never asks for keys or seed phrases, never holds funds,
            and every payment goes wallet-to-wallet on Solana. Always check the recipient
            address in your wallet before signing.
          </footer>
        </div>
      </body>
    </html>
  );
}
