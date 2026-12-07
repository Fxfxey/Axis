import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-3d": ["skinview3d"],
          "vendor-icons": ["lucide-react"],
        },
      },
    },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    proxy: {
      "/api/bmclapi": {
        target: "https://bmclapi2.bangbang93.com",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/bmclapi/, ""),
      },
      "/api/mojang": {
        target: "https://piston-meta.mojang.com",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/mojang/, ""),
      },
    },
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
});
