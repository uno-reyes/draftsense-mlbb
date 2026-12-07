import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('react-dom') || id.includes('react')) return 'vendor-react';
            if (id.includes('@google/genai')) return 'vendor-genai';
            return 'vendor-misc';
          }
          if (
            id.includes('src/utils/combatMechanics') ||
            id.includes('src/utils/proDraftFrameworks') ||
            id.includes('src/utils/predictionEngine')
          ) {
            return 'draft-engines';
          }
          return undefined;
        },
      },
    },
  },
});
