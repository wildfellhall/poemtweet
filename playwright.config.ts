import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', fullyParallel: false, workers: 1, timeout: 30000,
  webServer: { command: 'npm run dev', url: 'http://127.0.0.1:5176', reuseExistingServer: true },
  use: { baseURL: 'http://127.0.0.1:5176', viewport: { width: 1440, height: 1000 },
    launchOptions: { executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined) },
    screenshot: 'only-on-failure', trace: 'retain-on-failure',
  },
});
