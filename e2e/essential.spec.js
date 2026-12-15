import { test, expect } from "@playwright/test";

test("Essencial em tela pequena, temas por conta e seleção de ficha offline", async ({
  page,
  context,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.getByRole("button", { name: "Usar sem conta" }).click();
  await page.getByRole("navigation").waitFor();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const db = await new Promise((resolve) => {
      const req = indexedDB.open("pumpi-local", 1);
      req.onsuccess = () => resolve(req.result);
    });
    const tx = db.transaction("records", "readwrite");
    const plans = [
      "Full Body A",
      "Full Body B",
      "Inferiores",
      "Superiores",
    ].map((name, id) => ({
      id: id + 1,
      name,
      lower: Array.from({ length: id === 3 ? 5 : 6 }, (_, i) => ({
        id: i + 1,
        machine: "Leg press",
        weight: 20 + i,
        weightHistory: [{ weight: 20 + i }],
        series: 3,
        reps: 10,
      })),
      upper: [],
    }));
    const sessions = Array.from({ length: 12 }, (_, i) => {
      const startedAt = Date.now() - (i + 1) * 86400000;
      return {
        ...plans[i % 4],
        id: i + 1,
        status: "done",
        date: new Date(startedAt).toISOString(),
        startedAt,
        templateName: plans[i % 4].name,
        finishedAt: startedAt + 2400000,
      };
    });
    tx.objectStore("records").put(
      {
        plans,
        sessions,
        preferences: { appearance: "dia" },
        outbox: [],
        deletedSessions: {},
        deletedPlans: {},
      },
      "workouts:device",
    );
    await new Promise((resolve) => (tx.oncomplete = resolve));
    db.close();
  });
  await context.setOffline(true);
  await page.reload();
  const nav = (name) =>
    page.getByRole("navigation").getByRole("button", { name }).click();
  for (const tab of ["Treinos", "Fichas", "Métricas", "Perfil"]) {
    await nav(tab);
    await expect(
      page.getByRole("heading", { name: tab, exact: true }),
    ).toBeVisible();
    expect(
      await page
        .locator(".essential")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    if (process.env.CAPTURE)
      await page.screenshot({ path: process.env.CAPTURE + "/" + tab + ".png" });
    if (tab === "Métricas") {
      await page.getByText("Recordes", { exact: true }).click();
      await expect(page.getByText("Meus PRs")).toBeVisible();
      await page.getByText("Conquistas", { exact: true }).click();
      await expect(page.getByText("Primeira Semana")).toBeVisible();
    }
  }
  await page.getByText("Dias de treino", { exact:true }).click();
  await page.getByRole("button",{name:"Sex",exact:true}).click();
  await nav("Métricas");
  await expect(page.getByText(/de 4 treinos/)).toBeVisible();
  await nav("Perfil");
  await page.getByLabel("Aparência").selectOption("noite");
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(56, 40, 31)",
  );
  await page.reload();
  await nav("Perfil");
  await expect(page.getByLabel("Aparência")).toHaveValue("noite");
  await nav("Treinos");
  await expect(page.getByLabel("Escolher treino")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Iniciar treino", exact: true })
    .click();
  await expect(page.getByText("Treino em andamento", { exact: true })).toBeVisible();
  await expect(page.getByPlaceholder("kg")).toHaveCount(0);
  await page.getByRole("button", { name: "← Voltar", exact: true }).click();
  await nav("Fichas");
  await page.getByText("Full Body B", { exact: true }).click();
  await page.getByRole("button", { name: "Iniciar treino com esta ficha" }).click();
  await expect(page.getByText("0/6 exercícios concluídos", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Iniciar descanso")).toBeVisible();
  await expect(page.getByPlaceholder("kg").first()).toHaveValue("20");
  expect(errors).toEqual([]);
});

test("descanso offline pausa, retoma, para no zero e permite repetir", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.clock.install();
  await page.goto("/");
  await page.getByText("Usar sem conta").click();
  await expect(page.locator(".wordmark")).toContainText("🍑");
  await context.setOffline(true);
  await page.getByText("Iniciar treino", { exact: true }).click();
  const minutes = page.getByLabel("Minutos", { exact: true });
  const seconds = page.getByLabel("Segundos", { exact: true });
  const play = page.getByLabel("Iniciar descanso");
  const timer = page.getByRole("timer");
  const elapsed = await page.getByTestId("session-time").boundingBox();
  const rest = await page.getByRole("region", { name: "Cronômetro de descanso" }).boundingBox();
  expect(rest.y).toBeGreaterThanOrEqual(elapsed.y + elapsed.height);
  await minutes.selectOption("0");
  await expect(play).toBeDisabled();
  await minutes.selectOption("1");
  await seconds.selectOption("5");
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + "/Pausa.png" });
  await play.click();
  await page.clock.fastForward(60000);
  await expect(timer).toHaveText("00:05");
  await page.getByLabel("Pausar descanso").click();
  await page.clock.fastForward(10000);
  await expect(timer).toHaveText("00:05");
  await page.getByLabel("Continuar descanso").click();
  await page.clock.fastForward(6000);
  await expect(timer).toHaveText("00:00");
  await expect(page.getByText("Fim da pausa")).toBeVisible();
  await page.clock.fastForward(60000);
  await expect(timer).toHaveText("00:00");
  await play.click();
  await expect(timer).toHaveText("01:05");
  await page.getByLabel("Redefinir descanso").click();
  await expect(seconds).toHaveValue("5");
  await expect(minutes).toHaveValue("1");
});
