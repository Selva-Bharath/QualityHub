import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Dev: forward /api to Flask, so the browser sees one origin (same as nginx in prod)
    proxy: { "/api": "http://127.0.0.1:5000" },
  },
});
