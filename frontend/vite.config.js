import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the API runs on Flask (port 5000); Vite forwards /api there.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://127.0.0.1:5000" } },
});
