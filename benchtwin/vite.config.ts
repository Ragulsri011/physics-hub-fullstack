import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
export default defineConfig({
  plugins:[react(),tailwind()],
  base:'/static/benchtwin/',
  build:{outDir:'../backend/static/benchtwin',emptyOutDir:true,manifest:true,rollupOptions:{output:{entryFileNames:'benchtwin.js',assetFileNames:'[name][extname]',chunkFileNames:'[name].js',manualChunks(id){if(id.includes('/node_modules/three/'))return 'three-vendor';if(id.includes('/node_modules/@react-three/drei/'))return 'drei-vendor';if(id.includes('/node_modules/@react-three/fiber/'))return 'fiber-vendor';if(/\/node_modules\/(react|react-dom|scheduler)\//.test(id))return 'react-vendor';if(id.includes('/node_modules/zustand/'))return 'state-vendor';}}}},
  server:{port:5173}
});

