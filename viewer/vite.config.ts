import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `npm run dev:viewer` gives hot reload for viewer work; API calls go to the MCP process on 4747.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { "/api": "http://127.0.0.1:" + (process.env.GLANCE_PORT ?? 4747) },
    fs: { allow: [".."] },
  },
});
