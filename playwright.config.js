import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  use: {
    baseURL: "http://localhost:4173",
    launchOptions: process.env.PUMPI_CHROMIUM ? { executablePath: process.env.PUMPI_CHROMIUM } : {},
  },
  webServer: {
    command: "npm run build && npm run preview -- --port 4173 --strictPort",
    url: "http://localhost:4173",
    env: { VITE_SUPABASE_URL: "https://pumpi-test.invalid", VITE_SUPABASE_ANON_KEY: "test-only", VITE_PUMPI_RECOVERY_CODE: "true", VITE_PUMPI_PLANS_SYNC: "true" },
  },
});
