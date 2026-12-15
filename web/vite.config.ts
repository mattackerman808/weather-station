import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

// Where `/api` and `/ws` are proxied in dev: the local server by default
// (`npm run dev` runs both). Point it at a deployed instance to work on the
// UI against real data with no device credentials on the laptop:
//   WEATHER_UPSTREAM=http://weather-host:4200 npm run dev -w @weather/web
const upstream = (process.env.WEATHER_UPSTREAM || 'http://localhost:4200').replace(/\/$/, '');

export default defineConfig({
  plugins: [sveltekit()],
  server: {
    port: 5175,
    strictPort: true,
    proxy: {
      '/api': { target: upstream, changeOrigin: true, secure: false },
      '/ws': { target: upstream.replace(/^http/, 'ws'), ws: true, changeOrigin: true, secure: false },
    },
  },
});
