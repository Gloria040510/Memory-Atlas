import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: '../dist/december',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        // The Atlas star map uses the same palace artwork as the installation.
        assetFileNames: (asset) => asset.names.includes('winter-palace.webp')
          ? 'assets/winter-palace.webp'
          : 'assets/[name]-[hash][extname]',
      },
    },
  },
});
