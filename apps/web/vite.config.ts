import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { localDataPlugin } from "./vite-plugin-local-data";

const openAiProxy = {
  "/api/openai": {
    target: "https://api.openai.com",
    changeOrigin: true,
    rewrite: (proxyPath: string) => proxyPath.replace(/^\/api\/openai/, ""),
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), localDataPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    proxy: openAiProxy,
  },
  preview: {
    proxy: openAiProxy,
  },
});
