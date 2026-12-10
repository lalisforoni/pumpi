import { expect, test } from "@playwright/test";

const authHost = "https://pumpi-test.invalid";
const accountIds = {
  a: "00000000-0000-4000-8000-000000000001",
  b: "00000000-0000-4000-8000-000000000002",
};
const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS, HEAD",
  "access-control-allow-headers": "*",
};

function session(account) {
  const user = { id: accountIds[account], email: `${account}@example.test`, aud: "authenticated", user_metadata: {} };
  const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const access_token = `${part({ alg: "HS256" })}.${part({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })}.dGVzdA`;
  return { access_token, refresh_token: "fixture-token", expires_in: 3600, token_type: "bearer", user };
}

async function login(page, account) {
  await page.getByPlaceholder("Email", { exact: true }).fill(`${account}@example.test`);
  await page.getByPlaceholder("Senha", { exact: true }).fill("fixture-password");
  await page.getByRole("button", { name: "Entrar na conta", exact: true }).click();
  await expect(page.getByRole("button", { name: /Fichas/ })).toBeVisible();
}

test("logout offline isola contas e preserva fichas de uma conta com servidor indisponível", async ({ page, context }) => {
  await context.route(`${authHost}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.pathname === "/auth/v1/token") {
      const email = request.postDataJSON().email;
      return route.fulfill({ json: session(email[0]), headers });
    }
    return route.fulfill({ status: 503, json: { message: "Serviço temporariamente indisponível" }, headers });
  });

  await page.goto("/");
  await login(page, "a");
  await page.getByRole("button", { name: /Fichas/ }).click();
  await page.getByRole("button", { name: "Criar nova ficha" }).click();
  await expect(page.getByText("Treino A", { exact: true })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: /Fichas/ }).click();
  await expect(page.getByText("Treino A", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Perfil/ }).click();
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(page.getByRole("button", { name: "Entrar na conta", exact: true })).toBeEnabled();

  await page.reload();
  await expect(page.getByRole("button", { name: "Entrar na conta", exact: true })).toBeVisible();
  await context.setOffline(false);
  await login(page, "b");
  await page.getByRole("button", { name: /Fichas/ }).click();
  await expect(page.getByText("Nenhuma ficha criada ainda.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: /Perfil/ }).click();
  await context.route(`${authHost}/auth/v1/logout**`, (route) => route.fulfill({ status: 204, headers }));
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(page.getByRole("button", { name: "Entrar na conta", exact: true })).toBeEnabled();
  await login(page, "a");
  await page.getByRole("button", { name: /Fichas/ }).click();
  await expect(page.getByText("Treino A", { exact: true })).toBeVisible();
});

test("recuperação exige sessão de recuperação e envia a nova senha", async ({ page, context }) => {
  let submitted = false;
  await context.route(`${authHost}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "pkce") {
      return route.fulfill({ json: session("a"), headers });
    }
    if (url.pathname === "/auth/v1/user" && request.method() === "PUT") {
      submitted = request.postDataJSON().password === "new-fixture-password";
      return route.fulfill({ json: session("a").user, headers });
    }
    return route.fulfill({ status: 404, json: { message: "Fixture indisponível" }, headers });
  });

  await page.goto("/?recovery=1");
  await expect(page.getByRole("heading", { name: "Recuperar senha" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar nova senha" })).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem("pumpi_auth-code-verifier", JSON.stringify("fixture-verifier/recovery")));
  await page.goto("/?recovery=1&code=fixture-code");
  await page.getByLabel("Nova senha").fill("new-fixture-password");
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(page.getByRole("button", { name: "Entrar na conta", exact: true })).toBeVisible();
  expect(submitted).toBe(true);
});

test("mantém treino após HTTP 503 e remove a operação depois da confirmação", async ({ page, context }) => {
  let accept = false;
  let attempts = 0;
  let row;
  await context.route(`${authHost}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.pathname === "/auth/v1/token") return route.fulfill({ json: session("a"), headers });
    if (url.pathname === "/rest/v1/sessions") {
      if (request.method() === "POST") {
        attempts++;
        if (!accept) return route.fulfill({ status: 503, json: { message: "Serviço indisponível" }, headers });
        row = request.postDataJSON();
        return route.fulfill({ status: 201, json: { id: row.id, user_id: row.user_id }, headers });
      }
      return route.fulfill({ json: row && !url.searchParams.has("id") ? [row] : [], headers });
    }
    return route.fulfill({ status: 503, json: { message: "Serviço indisponível" }, headers });
  });

  await page.goto("/");
  await login(page, "a");
  await page.getByRole("button", { name: "Iniciar treino", exact: true }).click();
  await expect(page.getByRole("button", { name: "Finalizar treino" })).toBeVisible();
  const pending = () => page.evaluate((uid) => new Promise((resolve, reject) => {
    const open = indexedDB.open("pumpi-local", 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction("records").objectStore("records").get(`workouts:${uid}`);
      read.onerror = () => reject(read.error);
      read.onsuccess = () => resolve(read.result?.outbox.length);
      db.close();
    };
  }), accountIds.a);

  await expect.poll(() => attempts).toBeGreaterThan(0);
  await expect.poll(pending).toBe(1);
  await page.reload();
  await expect(page.getByText("Em andamento", { exact: true })).toBeVisible();
  await expect(page.getByText(/Pendente de sincronização/)).toBeVisible();
  accept = true;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(pending).toBe(0);
  expect(row.data.status).toBe("active");
  expect(row.user_id).toBe(accountIds.a);
});

test("mostra apenas agregados da batalha e permite compartilhar e revogar o próprio placar", async ({ page, context }) => {
  const battleId = "00000000-0000-4000-8000-000000000010";
  const requests = [];
  let opponentReads = 0;
  let shared = false;
  await context.route(`${authHost}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.pathname === "/auth/v1/token") return route.fulfill({ json: session("a"), headers });
    if (url.pathname === "/rest/v1/rpc/pumpi_battle_scoreboard") {
      const args = request.postDataJSON();
      requests.push(args);
      if (typeof args.share_score === "boolean") shared = args.share_score;
      const opponent = shared ? { value: 5, records: 5 } : null;
      return route.fulfill({ json: { shared, mine: { value: 2, records: 2 }, opponent }, headers });
    }
    if (url.pathname === "/rest/v1/battles") {
      return route.fulfill({ json: [{
        id: battleId, challenger_id: accountIds.a, opponent_id: accountIds.b, type: "total",
        created_at: "2026-12-10T00:00:00Z", ends_at: "2026-12-17T00:00:00Z",
      }], headers });
    }
    if (url.pathname === "/rest/v1/sessions" && url.searchParams.get("user_id") === `eq.${accountIds.b}`) {
      opponentReads++;
    }
    return route.fulfill({ json: [], headers });
  });

  await page.goto("/");
  await login(page, "a");
  await page.getByRole("button", { name: /Amigos/ }).click();
  await page.getByRole("button", { name: "Progresso", exact: true }).click();
  await page.getByText("Treinos concluídos", { exact: false }).click();
  await expect(page.getByText("Aguardando o compartilhamento do outro participante.")).toBeVisible();
  await expect(page.getByText("Registros amiga", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Compartilhar meu placar", exact: true }).click();
  await expect(page.getByText("Registros amiga", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Parar de compartilhar meu placar" }).click();
  await expect(page.getByRole("button", { name: "Compartilhar meu placar", exact: true })).toBeVisible();
  expect(requests).toEqual([
    { battle_id: battleId },
    { battle_id: battleId, share_score: true },
    { battle_id: battleId, share_score: false },
  ]);
  expect(opponentReads).toBe(0);
});

test("recupera por código no próprio app sem autenticar a conta automaticamente", async ({ page, context }) => {
  let verify;
  let updated = false;
  let recoveryRequests = 0;
  await context.route(`${authHost}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.pathname === "/auth/v1/recover") {
      recoveryRequests++;
      return route.fulfill({ json: {}, headers });
    }
    if (url.pathname === "/auth/v1/verify") {
      verify = request.postDataJSON();
      if (verify.token !== "123456") return route.fulfill({ status: 403, json: { message: "Código inválido" }, headers });
      return route.fulfill({ json: session("a"), headers });
    }
    if (url.pathname === "/auth/v1/user" && request.method() === "PUT") {
      updated = request.postDataJSON().password === "new-fixture-password";
      return route.fulfill({ json: session("a").user, headers });
    }
    return route.fulfill({ status: 404, json: {}, headers });
  });
  await page.goto("/");
  await page.getByPlaceholder("Email", { exact: true }).fill("a@example.test");
  await page.getByRole("button", { name: "Esqueci minha senha" }).click();
  await expect(page.getByRole("button", { name: "Reenviar código" })).toBeDisabled();
  await expect(page.getByLabel("Nova senha")).toHaveCount(0);
  await page.getByLabel("Código de recuperação").fill("000000");
  await page.getByRole("button", { name: "Confirmar código" }).click();
  await expect(page.getByRole("alert")).toContainText("Código inválido ou expirado");
  await page.getByLabel("Código de recuperação").fill("123456");
  await page.getByRole("button", { name: "Confirmar código" }).click();
  await page.getByLabel("Nova senha").fill("new-fixture-password");
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(page.getByText("Senha alterada. Entre com sua nova senha.")).toBeVisible();
  expect(verify).toMatchObject({ email: "a@example.test", type: "recovery" });
  expect(recoveryRequests).toBe(1);
  expect(updated).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem("pumpi_auth"))).toBeNull();
});
