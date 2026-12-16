const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  // A test.only left in by accident would skip the rest and still pass.
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  outputDir: 'test-results',
  use: {
    baseURL: 'http://127.0.0.1:4173'
  },
  projects: [
    { name: 'webkit', use: { browserName: 'webkit' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'chromium', use: { browserName: 'chromium' } }
  ],
  webServer: {
    command: 'node tests/static-server.js',
    url: 'http://127.0.0.1:4173/tests/fixtures/basemap-cache.html',
    reuseExistingServer: !process.env.CI && !process.env.PARKING_TEST_SITE
  }
});
