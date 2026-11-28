import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// VITE_BASE sets the deploy subpath; prod serves the app at root ("/").
// Dev defaults to "/" so localhost URLs stay short.
export default defineConfig({
  base: process.env.VITE_BASE ?? "/",
  plugins: [react()],
  server: {
    proxy: { "/api": "http://localhost:8081" },
  },
  build: {
    outDir: "dist",
  },
})
