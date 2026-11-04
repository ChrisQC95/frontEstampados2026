import fs from 'node:fs'
import path from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'

const certDirectory = path.resolve(__dirname, './certs')
const certificatePath = path.join(certDirectory, 'dev-cert.pem')
const certificateKeyPath = path.join(certDirectory, 'dev-key.pem')
const https = fs.existsSync(certificatePath) && fs.existsSync(certificateKeyPath)
  ? { cert: fs.readFileSync(certificatePath), key: fs.readFileSync(certificateKeyPath) }
  : undefined

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: '0.0.0.0',
    https,
    // Mantiene la API en HTTP entre Vite y Spring, pero el navegador móvil
    // solo ve la conexión HTTPS de Vite (evita contenido mixto en iOS).
    proxy: {
      '/api': { target: 'http://127.0.0.1:8080', changeOrigin: true },
      '/archivos': { target: 'http://127.0.0.1:8080', changeOrigin: true },
    },
  },
})
