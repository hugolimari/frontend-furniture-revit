import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');

          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/scheduler/')
          ) {
            return 'react-vendor';
          }

          if (
            normalized.includes('/node_modules/three/') &&
            !normalized.includes('/node_modules/three/examples/jsm/exporters/') &&
            !normalized.includes('/node_modules/three/examples/jsm/libs/fflate')
          ) {
            return 'three-core';
          }

          if (
            normalized.includes('/node_modules/@react-three/') ||
            normalized.includes('/node_modules/three-stdlib/') ||
            normalized.includes('/node_modules/troika-') ||
            normalized.includes('/node_modules/suspend-react/') ||
            normalized.includes('/node_modules/zustand/')
          ) {
            return 'r3f-drei';
          }

          if (normalized.includes('/node_modules/lucide-react/')) {
            return 'lucide-icons';
          }

          if (normalized.includes('/src/core/')) {
            return 'kubic-core';
          }
        },
      },
    },
  },
});
