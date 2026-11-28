// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, cloudflare (build-only, unless disabled),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// Production on your own server: `cloudflare: false` + Nitro → `npm run build` then `npm run start`
// (outputs `.output/` for Node/Docker). Cloudflare deploy: remove Nitro, drop `cloudflare: false`, use wrangler.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { nitro } from "nitro/vite";

// SSR entry stays `src/server.ts` (Worker-style fetch handler); Nitro adapts it for Node.
export default defineConfig({
  cloudflare: false,
  tanstackStart: {
    server: { entry: "server" },
  },
  plugins: [nitro()],
  server: {
    proxy: {
      "/api": { target: "http://127.0.0.1:4100", changeOrigin: true },
      "/instruction-media": { target: "http://127.0.0.1:4100", changeOrigin: true },
      "/best-conversation-media": { target: "http://127.0.0.1:4100", changeOrigin: true },
    },
  },
});
