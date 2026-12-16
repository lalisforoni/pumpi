import { test, expect } from "@playwright/test";
test.use({ viewport: { width: 375, height: 812 } });
async function start(page) {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.getByText("Usar sem conta").click();
  await page.getByRole("navigation").getByText("Fichas").click();
  await page.getByText("Importar ficha").click();
}
test("ficha do personal, série, aquecimento, máquina ocupada e Story offline", async ({
  page,
  context,
}) => {
  await start(page);
  page.on("pageerror", (err) => console.log("Erro no navegador", err.message));
  await context.setOffline(true);
  await page
    .getByLabel("Texto da ficha")
    .fill("Leg press 1x15 aquecimento + 3x12 40 kg\nSupino 3x10 8 kg");
  await page.getByText("Revisar ficha").click();
  await page.getByText("Salvar como nova ficha").click();
  await page.getByText("Minha ficha").click();
  const download = page.waitForEvent("download");
  await page.getByText("Compartilhar ficha com aluno").click();
  const file = await (await download).path();
  const plan = JSON.parse(
    await (await import("node:fs/promises")).readFile(file, "utf8"),
  );
  expect(plan.lower[0].sets).toHaveLength(4);
  expect(plan.lower[0].sets[0].warm).toBe(true);
  await page.getByText("Iniciar treino com esta ficha").click();
  await page.getByLabel("Concluir Aquecimento 1").click();
  await page.getByLabel("Concluir Série 1", { exact: true }).first().click();
  await page.getByLabel("Série 2 carga").first().fill("45");
  await page.getByLabel("Concluir Série 2", { exact: true }).first().click();
  await page.getByLabel("Opções de Leg press").click();
  await page.getByText("Regulagens", { exact: true }).click();
  await page.getByLabel("Regulagens").fill("Banco 3");
  await page.getByText("Salvar neste aparelho").click();
  await expect(page.getByText("Salvar neste aparelho")).toHaveCount(0);
  if (process.env.CAPTURE)
    await page.screenshot({ path: process.env.CAPTURE + "/Series.png" });
  await page.getByLabel("Opções de Supino").click();
  await page.getByText(/Máquina ocupada/).click();
  await page
    .getByPlaceholder("Digite ou escolha uma máquina...")
    .fill("Flexão");
  await page.getByRole("button", { name: "+", exact: true }).click();
  await expect(page.getByText("Hoje no lugar de Supino")).toBeVisible();
  await page.getByText("Finalizar treino").click();
  await page.getByText("Criar Story").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByText("Compartilhar ou baixar PNG")).toBeEnabled();
  if (process.env.CAPTURE)
    await (
      await import("node:fs/promises")
    ).writeFile(
      process.env.CAPTURE + "/Story.png",
      Buffer.from(
        await page
          .locator("canvas")
          .last()
          .evaluate((c) => c.toDataURL().split(",")[1]),
        "base64",
      ),
    );
  await page.getByText("Transparente").click();
  await expect(page.getByText("Compartilhar ou baixar PNG")).toBeEnabled();
  const output = page.waitForEvent("download");
  await page.getByText("Compartilhar ou baixar PNG").click();
  expect((await output).suggestedFilename()).toBe("pumpi-story.png");
  await page.reload();
  await page.getByText("Minha ficha").click();
  await expect(page.getByLabel("Série 2 carga").first()).toHaveValue("45");
  await page.getByText("Voltar para meus treinos").click();
  await page.getByRole("navigation").getByText("Fichas").click();
  await page.getByText("Minha ficha").click();
  await expect(page.getByText("Supino", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Série 2 carga").first()).toHaveValue("40");
});
test("OCR de imagem e leitura de PDF no dispositivo", async ({
  page,
  context,
}) => {
  test.setTimeout(60000);
  await start(page);
  page.on("pageerror", (err) => console.log("Erro no navegador", err.message));
  await context.setOffline(true);
  const img = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 200;
    const c = canvas.getContext("2d");
    c.fillStyle = "white";
    c.fillRect(0, 0, 900, 200);
    c.fillStyle = "black";
    c.font = "52px Arial";
    c.fillText("Leg press 3x12 40 kg", 50, 110);
    return canvas.toDataURL().split(",")[1];
  });
  const input = page.getByLabel("Arquivo da ficha");
  await input.setInputFiles({
    name: "ex.png",
    mimeType: "image/png",
    buffer: Buffer.from(img, "base64"),
  });
  await expect(page.getByLabel("Texto da ficha")).toHaveValue(/press/i, {
    timeout: 25000,
  });
  const doc = await page.context().newPage();
  await doc.setContent("<p>Supino 3x10 8 kg</p>");
  const pdf = await doc.pdf();
  await doc.close();
  await input.setInputFiles({
    name: "test.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await expect(page.getByLabel("Texto da ficha")).toHaveValue(/Supino/, {
    timeout: 12000,
  });
  await input.setInputFiles({
    name: "ficha.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("exercício;séries;repetições;carga\nRosca;3;10;7,5"),
  });
  await expect(page.getByLabel("Texto da ficha")).toHaveValue(
    /Rosca 3x10 7,5 kg/,
  );
});
