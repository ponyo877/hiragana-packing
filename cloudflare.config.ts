import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "hiragana-packing",
    entrypoint: "worker/index.js",
    compatibilityDate: "2026-12-01",
    assets: { runWorkerFirst: ["/", "/api/*", "/HP1*"] },
    env: {
      ASSETS: bindings.assets(),
      LIMIT: bindings.rateLimit({ namespace: "8702", simple: { limit: 10, period: 60 } }),
    },
    exports: {
      Judge: exports.durableObject({ storage: "sqlite" }),
      Ranking: exports.durableObject({ storage: "sqlite" }),
    },
    observability: { enabled: true },
    domains: ["hiragana-packing.ponyo877.com"],
    workersDev: true,
    previewUrls: false,
  },
});
