// @ts-check
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";

const APP_URL = process.env.PUBLIC_APP_URL ?? "http://localhost:3000";

export default defineConfig({
  // On Vercel the project's production domain is provided at build time, so DOCS_SITE is only needed elsewhere.
  site:
    process.env.DOCS_SITE ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:4321"),
  integrations: [
    starlight({
      title: "Binwise docs",
      description: "User guide for Binwise, the Meteora DLMM backtester and position planner.",
      logo: { dark: "./src/assets/logo.svg", light: "./src/assets/logo-light.svg" },
      favicon: "/favicon.svg",
      social: [
        { icon: "github", label: "GitHub", href: "https://github.com/Divine572/binwise" },
        { icon: "external", label: "Open the app", href: APP_URL },
      ],
      customCss: ["./src/styles/theme.css"],
      lastUpdated: false,
      pagination: true,
      sidebar: [
        {
          label: "Start here",
          items: [
            { label: "What is Binwise", slug: "index" },
            { label: "Quick tour", slug: "start/quick-tour" },
            { label: "Running Binwise", slug: "start/running" },
          ],
        },
        {
          label: "Guide",
          items: [
            { label: "Finding a pool", slug: "guide/pools" },
            { label: "Backtesting a strategy", slug: "guide/backtest" },
            { label: "Strategy grid", slug: "guide/strategy-grid" },
            { label: "Survivorship check", slug: "guide/survivorship" },
            { label: "Calibration report", slug: "guide/calibration" },
            { label: "Opening a position", slug: "guide/open-position" },
          ],
        },
        {
          label: "Reference",
          items: [
            { label: "Every number explained", slug: "reference/data-points" },
            { label: "Empty, loading and error states", slug: "reference/states" },
            { label: "How the replay works", slug: "reference/methodology" },
            { label: "Data sources", slug: "reference/data-sources" },
            { label: "FAQ and troubleshooting", slug: "reference/faq" },
          ],
        },
      ],
    }),
  ],
});
