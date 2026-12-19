import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

const projectRoot = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  // Resolve from this file so builds also work when the workspace is mounted
  // through a sandbox junction or symlink.
  root: projectRoot,
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5180,
    strictPort: true,
  },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('index.html', import.meta.url)),
        pet: fileURLToPath(new URL('pet.html', import.meta.url)),
      },
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/')
          if (normalized.includes('/node_modules/react/') || normalized.includes('/node_modules/react-dom/')) {
            return 'vendor-react'
          }
          if (
            normalized.includes('/node_modules/react-markdown/')
            || normalized.includes('/node_modules/remark-gfm/')
            || normalized.includes('/node_modules/prism-react-renderer/')
            || normalized.includes('/node_modules/unified/')
            || normalized.includes('/node_modules/micromark')
            || normalized.includes('/node_modules/mdast')
            || normalized.includes('/node_modules/hast')
          ) {
            return 'vendor-markdown'
          }
          if (normalized.includes('/node_modules/lucide-react/')) {
            return 'vendor-icons'
          }
          if (normalized.includes('/node_modules/ogl/') || normalized.includes('/node_modules/motion/')) {
            return 'vendor-motion'
          }
          return undefined
        },
      },
    },
  },
})
