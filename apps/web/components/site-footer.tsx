import { Logo } from "./logo";

export function SiteFooter() {
  return (
    <footer className="mt-10 border-t border-line">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-5 text-[13px] text-ink-3 sm:px-5">
        <span className="flex items-center gap-2">
          <Logo size={16} />
          Backtests are simulations of past data, not financial advice.
        </span>
        <span className="sm:ml-auto">
          Market data by{" "}
          <a className="text-ink-2 underline-offset-2 hover:underline" href="https://www.geckoterminal.com" target="_blank" rel="noreferrer">
            GeckoTerminal
          </a>{" "}
          via the{" "}
          <a className="text-ink-2 underline-offset-2 hover:underline" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
            Coingecko API
          </a>
          . Pool and position data from Meteora.
        </span>
      </div>
    </footer>
  );
}
