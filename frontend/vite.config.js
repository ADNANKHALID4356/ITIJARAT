import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { cspPlugin, noRocketLoaderPlugin } from './csp.config.js'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), cspPlugin(), noRocketLoaderPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
    dedupe: ['react', 'react-dom', 'react-is', 'prop-types'] // Prevent duplicate React instances
  },
  build: {
    // Phase 2.2: Aggressive optimization for fastest initial load
    // Phase 5: Copy service worker to dist
    copyPublicDir: true,
    rollupOptions: {
      treeshake: {
        moduleSideEffects: false,
        propertyReadSideEffects: false,
        tryCatchDeoptimization: false
      },
      output: {
        format: 'es',
        // Optimized chunking for maximum caching
        manualChunks(id) {
          // Core React - rarely changes
          if (id.includes('node_modules/react/') || 
              id.includes('node_modules/react-dom/') ||
              id.includes('node_modules/react-is') ||
              id.includes('node_modules/scheduler') ||
              id.includes('node_modules/prop-types')) {
            return 'react-core';
          }
          // Router - moderate change frequency
          if (id.includes('node_modules/react-router')) {
            return 'router';
          }
          // React Query - data fetching
          if (id.includes('node_modules/@tanstack')) {
            return 'query';
          }
          // Heavy UI libraries - separate for better caching (LAZY LOAD THESE)
          if (id.includes('node_modules/@mui') || 
              id.includes('node_modules/@emotion')) {
            return 'mui';
          }
          // Recharts and its private dependencies (redux, immer, decimal...)
          // are only used by admin/vendor dashboards - keep them together in
          // one lazily loaded chunk.
          if (/node_modules\/(recharts|d3-|victory|redux|@reduxjs|react-redux|immer|reselect|decimal\.js-light|es-toolkit|eventemitter3)/.test(id)) {
            return 'charts';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'icons';
          }
          if (id.includes('node_modules/axios')) {
            return 'api';
          }
          // NOTE: deliberately no catch-all "vendor" chunk. A catch-all is
          // loaded on every page and drags admin-only libraries (react-dnd,
          // popper, redux...) into the storefront's first load. Rollup places
          // remaining dependencies next to the lazy routes that use them.
        },
        // Optimize chunk naming for better caching
        chunkFileNames: 'assets/js/[name].[hash].js',
        entryFileNames: 'assets/js/[name].[hash].js',
        assetFileNames: (assetInfo) => {
          if (assetInfo.name.endsWith('.css')) {
            return 'assets/css/[name].[hash].[ext]';
          }
          return 'assets/[name].[hash].[ext]';
        }
      },
    },
    // Phase 2.2: Maximum optimization
    minify: 'terser',
    terserOptions: {
      compress: {
        drop_console: true,
        drop_debugger: true,
        pure_funcs: ['console.log', 'console.info', 'console.debug'],
        passes: 2,
      },
      mangle: {
        safari10: true,
      },
      format: {
        comments: false,
      },
    },
    target: 'es2020', // Modern browsers only - smaller output
    cssCodeSplit: true,
    cssMinify: true,
    sourcemap: false, // No sourcemaps in production
    assetsInlineLimit: 2048, // Inline smaller assets only
    chunkSizeWarningLimit: 500,
    reportCompressedSize: false, // Faster builds
    commonjsOptions: {
      include: [/node_modules/],
      transformMixedEsModules: true,
      defaultIsModuleExports: true,
    },
  },
  optimizeDeps: {
    include: [
      'react',
      'react/jsx-runtime',
      'react-dom',
      'react-dom/client',
      'react-is',
      'prop-types',
      'react-router-dom',
      'hoist-non-react-statics'
    ],
    // Phase 2.2: Exclude heavy libraries from pre-bundling for better code-splitting
    exclude: [
      'recharts',
      'framer-motion',
      '@mui/material',
      '@mui/icons-material'
    ],
    esbuildOptions: {
      target: 'es2020',
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        secure: false,
      },
      // Used by `vite preview`, where images are same-origin as in production
      '/uploads': 'http://localhost:3001',
    },
  },
  cacheDir: 'node_modules/.vite',
})
