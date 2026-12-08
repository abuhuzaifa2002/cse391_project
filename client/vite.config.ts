import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// host:true lets phones on the same Wi-Fi open the site (needed to test QR codes)
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/uploads': 'http://localhost:4000',
      '/socket.io': { target: 'http://localhost:4000', ws: true },
    },
  },
});
