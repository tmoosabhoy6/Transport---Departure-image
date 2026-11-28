import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' keeps the build portable: Cloudflare Pages, Vercel, or a GitHub Pages sub-path.
export default defineConfig({
  plugins: [react()],
  base: './',
})
