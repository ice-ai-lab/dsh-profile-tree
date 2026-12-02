import { defineConfig } from 'vitest/config'

/** Vitest suites: host snapshot tests on node, client tests on jsdom. */
export default defineConfig({
  test: {
    environmentMatchGlobs: [['tests/*.client.spec.tsx', 'jsdom']],
    include: ['tests/**/*.spec.ts?(x)'],
  },
  resolve: {
    // The client test imports the sidebar-right registry straight from source.
    extensions: ['.ts', '.tsx', '.js'],
  },
  esbuild: {
    loader: 'tsx',
    include: [/\.tsx?$/],
  },
})
