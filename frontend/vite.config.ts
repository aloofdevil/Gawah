import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev: Vite on 5173 proxies /api to the FastAPI backend on 8000.
// Prod: FastAPI serves this build at / and the API at /api/*, so no proxy is needed.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // mocks.ts imports the shared fixtures from ../contract, outside this root.
    fs: { allow: [".."] },
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
  },
});
