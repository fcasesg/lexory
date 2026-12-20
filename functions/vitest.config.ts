import { defineConfig } from 'vitest/config'

// The files are not called *.test.ts, so the app's own test run leaves them alone.
export default defineConfig({ test: { include: ['test/**/*.ts'] } })
