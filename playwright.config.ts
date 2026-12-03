import { defineConfig, devices } from '@playwright/test';

// End-to-end flows run against the production build served by `vite preview`.
// This machine has no browser binaries, so these run in GitHub Actions (see
// .github/workflows/ci.yml); screenshots land in reports/out/screenshots.
export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  fullyParallel: false,
  retries: 0,
  // CI runs the frame-rate tests in a second pass, on their own, so a heavy
  // 3D test in another worker can't take their CPU; that pass writes its own file.
  reporter: [['list'], ['json', { outputFile: process.env.PW_JSON ?? 'reports/out/e2e-results.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:4173/',
    trace: 'off',
  },
  webServer: {
    command: 'npx vite preview --port 4173 --host 127.0.0.1 --strictPort',
    url: 'http://127.0.0.1:4173/',
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
});
