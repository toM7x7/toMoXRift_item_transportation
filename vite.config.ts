import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import federation from '@originjs/vite-plugin-federation'
import { dropUnreachable } from './kit/drop-unreachable.mjs'

const shared = [
  'react',
  'react-dom',
  'react/jsx-runtime',
  'three',
  '@react-three/fiber',
  '@react-three/drei',
  '@react-three/rapier',
  '@xrift/world-components',
]
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    ...(mode === 'item'
      ? [
          dropUnreachable(),
          federation({
            name: 'xrift_petal_transit',
            filename: 'remoteEntry.js',
            exposes: { './Item': './src/index.tsx' },
            shared: Object.fromEntries(
              shared.map((name) => [name, { requiredVersion: '*', import: false, generate: false }]),
            ),
          }),
        ]
      : []),
  ],
  resolve: { dedupe: shared },
  build: { target: 'esnext', minify: false, assetsDir: '', rollupOptions: { input: './src/item-entry.ts' } },
  define: { global: 'globalThis' },
}))
