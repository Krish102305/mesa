import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the API runs on Flask (port 5001; 5000 is taken by AirPlay on macOS).
// Vite forwards /api there. Set FLASK_PORT if you run Flask on another port.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": `http://127.0.0.1:${process.env.FLASK_PORT || 5001}` } },
});
