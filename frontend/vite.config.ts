import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The site and the API share one address, here and online, so cookies stay simple.
  server: { port: 3000, proxy: { "/api": { target: "http://localhost:8000" } } },
  // Fonts stay separate files, because the content security policy blocks data: addresses.
  build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 700 },
  test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] },
});
