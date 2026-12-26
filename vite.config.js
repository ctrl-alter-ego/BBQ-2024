import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'fs';
import path from 'path';

const key = path.resolve(__dirname, 'localhost-key.pem');
const cert = path.resolve(__dirname, 'localhost.pem');

// Use HTTPS when local certificates exist, except behind `netlify dev`, which proxies over HTTP.
const useHttps = !process.env.NETLIFY_DEV && fs.existsSync(key) && fs.existsSync(cert);

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    https: useHttps ? { key: fs.readFileSync(key), cert: fs.readFileSync(cert) } : undefined,
    // Make sure the server is accessible over the local network
    host: '0.0.0.0',
  },
})
