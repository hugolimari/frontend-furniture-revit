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
          if (
            id.includes('node_modules/three/') &&
            !id.includes('node_modules/three/examples/jsm/exporters/') &&
            !id.includes('node_modules/three/examples/jsm/libs/fflate')
          ) {
            return 'three-core';
          }
          if (id.includes('node_modules/@react-three/')) {
            return 'r3f-drei';
          }
        },
      },
    },
  },
});
