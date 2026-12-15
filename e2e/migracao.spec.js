import { expect, test } from "@playwright/test";

const legacy = {
  pumpi_v1: '{"sessions":[{"id":100,"status":"done","lower":[],"upper":[]}]}',
  pumpi_pending_sync: "[100]",
  pumpi_deleted_sessions: "[200]",
  pumpi_workout_days: "[1,3,5]",
  pumpi_friends_cache: "{",
  pumpi_workout_plans: '[{"id":300,"name":"Ficha antiga sem titularidade","lower":[],"upper":[]}]',
  pumpi_notification_settings: '{"enabled":true,"hour":"19:00"}',
};

const oldPage = "/ensaio-v1.html";

async function openLegacyFixture(page) {
  await page.route(`**${oldPage}`, (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>Leitura de armazenamento v1</title>" })
  );
  await page.goto(oldPage);
}

function transferRecords(page, backup) {
  return page.evaluate((backup) => new Promise((resolve, reject) => {
    const open = indexedDB.open("pumpi-local", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("records");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction("records", backup ? "readwrite" : "readonly");
      const store = transaction.objectStore("records");
      const records = {};
      if (backup) {
        for (const [key, value] of Object.entries(backup)) store.put(value, key);
      } else {
        const cursor = store.openCursor();
        cursor.onsuccess = () => {
          if (!cursor.result) return;
          records[cursor.result.key] = cursor.result.value;
          cursor.result.continue();
        };
      }
      transaction.oncomplete = () => {
        database.close();
        resolve(records);
      };
      transaction.onabort = () => {
        database.close();
        reject(transaction.error);
      };
    };
  }), backup);
}

test("preserva legado em quarentena e recupera o backup após ensaio de reversão", async ({ page, browser }) => {
  await openLegacyFixture(page);
  await page.evaluate((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
    localStorage.setItem("pumpi_auth", '{"fixture":"não deve entrar no backup"}');
  }, legacy);

  await page.goto("/");
  await page.getByRole("button", { name: "Usar sem conta" }).click();
  await page.getByRole("button", { name: /Fichas/ }).click();
  await expect(page.getByText("Ficha antiga sem titularidade")).toHaveCount(0);

  const initial = (await transferRecords(page))["legacy-v1"];
  expect(initial.entries).toEqual(legacy);
  expect(initial.valid).toEqual(Object.fromEntries(
    Object.keys(legacy).map((key) => [key, key !== "pumpi_friends_cache"])
  ));
  expect(initial.entries).not.toHaveProperty("pumpi_auth");

  await page.getByRole("button", { name: "Criar nova ficha" }).click();
  await expect(page.getByText("Treino A", { exact: true })).toBeVisible();
  await expect.poll(async () => (await transferRecords(page))["workouts:device"]?.plans.length).toBe(1);
  await page.reload();
  await page.getByRole("button", { name: /Fichas/ }).click();
  await expect(page.getByText("Treino A", { exact: true })).toBeVisible();
  const saved = await transferRecords(page);
  expect(saved["legacy-v1"]).toEqual(initial);
  expect(saved["workouts:device"]).toMatchObject({ sessions: [], outbox: [], deletedSessions: {} });

  await page.evaluate(async () => {
    for (const registration of await navigator.serviceWorker.getRegistrations()) {
      await registration.unregister();
    }
  });
  await openLegacyFixture(page);
  const readableByV1 = await page.evaluate((keys) =>
    Object.fromEntries(keys.map((key) => [key, localStorage.getItem(key)])), Object.keys(legacy)
  );
  expect(readableByV1).toEqual(legacy);
  expect(await transferRecords(page)).toEqual(saved);

  const recovered = await browser.newContext({ baseURL: page.url() });
  try {
    const fresh = await recovered.newPage();
    await openLegacyFixture(fresh);
    await transferRecords(fresh, JSON.parse(JSON.stringify(saved)));
    await fresh.goto("/");
    await fresh.getByRole("button", { name: /Fichas/ }).click();
    await expect(fresh.getByText("Treino A", { exact: true })).toBeVisible();
    await expect(fresh.getByText("Ficha antiga sem titularidade")).toHaveCount(0);
    expect(await transferRecords(fresh)).toEqual(saved);
  } finally {
    await recovered.close();
  }
});
