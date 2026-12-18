import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import { sentryVitePlugin } from "@sentry/vite-plugin";

const release = process.env.SENTRY_RELEASE || process.env.VITE_SENTRY_RELEASE || "gremlin-arena@dev";

export default defineConfig({
  plugins: [
    react(),
    // SENTRY:F17-releases
    sentryVitePlugin({
      org: process.env.SENTRY_ORG || "anhad-beri",
      project: process.env.SENTRY_PROJECT || "gremlin-web",
      authToken: process.env.SENTRY_AUTH_TOKEN,
      release: { name: release },
      disable: !process.env.SENTRY_AUTH_TOKEN,
      telemetry: false,
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  build: { sourcemap: true },
  define: {
    "import.meta.env.VITE_SENTRY_RELEASE": JSON.stringify(release),
  },
});
