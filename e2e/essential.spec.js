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
  await page.getByLabel("Escolher treino").selectOption("2");
  await page
    .getByRole("button", { name: "Iniciar treino", exact: true })
    .click();
  await expect(page.getByPlaceholder("kg").first()).toHaveValue("20");
  expect(errors).toEqual([]);
});
