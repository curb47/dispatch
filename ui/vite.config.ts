import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const uiPort = parseInt(process.env.VITE_PORT ?? '5173', 10);
const apiPort = parseInt(process.env.VITE_API_PORT ?? '3100', 10);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: uiPort,
    proxy: {
      '/api': {
        target: `http://localhost:${apiPort}`,
        changeOrigin: true,
        configure: (proxy) => {
          // Disable response buffering so SSE events stream through immediately
          proxy.on('proxyRes', (proxyRes) => {
            proxyRes.headers['cache-control'] = 'no-cache';
            proxyRes.headers['x-accel-buffering'] = 'no';
          });
        },
      },
    },
  },
})
