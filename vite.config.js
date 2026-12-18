const path = require('path');
const {defineConfig} = require('vite');
const react = require('@vitejs/plugin-react');

// Browser preview of LockNest. Files ending in .web.ts / .web.tsx are used in
// place of their phone versions (database, secure storage, camera, biometrics).
const extensions = [
  '.web.tsx',
  '.web.ts',
  '.web.jsx',
  '.web.js',
  '.tsx',
  '.ts',
  '.jsx',
  '.js',
  '.mjs',
  '.json',
];

module.exports = defineConfig({
  plugins: [react()],
  define: {
    __DEV__: JSON.stringify(true),
    global: 'globalThis',
  },
  resolve: {
    extensions,
    alias: [
      {
        // react-native-web, plus stubs for the Android-only APIs the app uses.
        find: /^react-native$/,
        replacement: path.resolve(__dirname, 'web/react-native.ts'),
      },
    ],
  },
  optimizeDeps: {
    exclude: ['react-native'],
    include: ['react-native-web', 'sql.js'],
    rolldownOptions: {
      resolve: {extensions},
    },
  },
});
