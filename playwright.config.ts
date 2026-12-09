import { defineConfig, devices } from "@playwright/test"

/**
 * E2E contra o Worker real (wrangler dev), servindo o build do frontend e a API no mesmo host,
 * como em produção. Banco isolado em .wrangler/e2e com dados fictícios.
 * Pré-requisitos: `pnpm build` e `bash tests/e2e/preparar.sh` (o script `pnpm e2e` faz os dois).
 */
const PORTA = 8799
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${PORTA}`,
    trace: "off",
    locale: "pt-BR",
    timezoneId: "America/Maceio",
  },
  projects: [
    { name: "sessao", testMatch: /sessao\.setup\.ts/ },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["sessao"],
    },
    {
      name: "celular",
      use: { ...devices["Pixel 7"] },
      grep: /@celular/,
      dependencies: ["sessao"],
    },
  ],
  webServer: {
    command: `pnpm exec wrangler dev --port ${PORTA} --persist-to .wrangler/e2e --log-level warn`,
    url: `http://localhost:${PORTA}/api/config`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { WRANGLER_SEND_METRICS: "false" },
  },
})
