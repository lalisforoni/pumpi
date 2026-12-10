import { expect, test } from "@playwright/test";

test("cria ficha, registra carga, finaliza e reabre o histórico offline", async ({ page, context }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (navigator.serviceWorker.controller) return;
    await new Promise((resolve) => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("#root")).not.toBeEmpty();

  await page.getByRole("button", { name: "Usar sem conta" }).click();
  await page.getByRole("button", { name: /Fichas/ }).click();
  await page.getByRole("button", { name: "Criar nova ficha" }).click();
  await page.getByText("Treino A", { exact: true }).click();
  await page.locator("input").first().fill("Força offline");
  await page.getByRole("button", { name: "Iniciar treino com esta ficha" }).click();
  await page.getByRole("button", { name: "+ Máquina" }).first().click();
  await page.getByPlaceholder("Digite ou escolha uma máquina...").fill("Máquina offline");
  await page.getByRole("button", { name: "+", exact: true }).click();
  await page.getByPlaceholder("kg").fill("45");
  await page.getByPlaceholder("kg").blur();
  await page.getByRole("button", { name: "Finalizar treino" }).click();
  await expect(page.getByRole("button", { name: "Fechar" })).toBeVisible();
  await page.reload();
  await expect(page.locator("#root")).not.toBeEmpty();
  await expect(page.getByText(/Máquina offline · 45kg/)).toBeVisible();
  await page.getByRole("button", { name: /Fichas/ }).click();
  await expect(page.getByText("Força offline")).toBeVisible();
  expect(errors).toEqual([]);
});
