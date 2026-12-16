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
    if (url.pathname === "/rest/v1/pumpi_workout_plans") return route.fulfill({ json: [], headers });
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

test("fichas da conta e fichas locais vinculadas usam o mesmo cartão e editor", async ({ page, context }) => {
  const exercise = { id: 1, machine: "Leg press", series: "3", reps: "12", weight: "40", weightHistory: [] };
  const local = [1, 2].map((id) => ({
    id, name: id === 1 ? "Treino A" : "Treino B", description: "Local", lower: [exercise], upper: [],
  }));
  const cloud = local.map((plan) => ({
    ...plan, id: "plan-" + plan.id, name: plan.name + " | Full Body", description: "Full Body",
  }));
  const sessions = local.map((plan) => ({
    id: plan.id + 10, data: {
      fromTemplate: true, templateId: plan.id, templateName: plan.name,
      lower: plan.lower, upper: [], date: "2026-01-01", status: "done",
    },
  }));
  let saved;
  await context.route(`${authHost}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.pathname.endsWith("/token")) return route.fulfill({ json: session("a"), headers });
    if (url.pathname.endsWith("/pumpi_apply_workout_plan")) {
      saved = request.postDataJSON();
      return route.fulfill({ json: true, headers });
    }
    const rows = url.pathname.endsWith("/sessions") ? sessions :
      url.pathname.endsWith("/pumpi_workout_plans") ? cloud.map((data) => ({ id: data.id, data, version: 1 })) : [];
    return route.fulfill({ json: url.searchParams.has("id") ? [] : rows, headers });
  });
  await page.clock.setFixedTime(new Date(2026, 0, 2, 9));
  await page.addInitScript((plans) => localStorage.setItem("pumpi_workout_plans", JSON.stringify(plans)), local);
  await page.goto("/");
  await login(page, "a");
  await page.getByRole("button", { name: /Fichas/ }).click();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(246, 240, 226)");
  for (const plan of [...cloud, ...local]) {
    await page.getByText(plan.name, { exact: true }).click();
    await expect(page.locator("input").first()).toHaveValue(plan.name);
    await expect(page.getByPlaceholder("kg").first()).toHaveValue("40");
    await page.getByText(/Voltar para fichas/).click();
  }
  await expect(page.locator("details")).toHaveCount(0);
  await page.clock.setFixedTime(new Date(2026, 0, 2, 21));
  await page.reload();
  await page.getByRole("button", { name: /Fichas/ }).click();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(56, 40, 31)");
  await page.getByText(cloud[0].name, { exact: true }).click();
  await page.locator("input").first().fill("Treino editado");
  await expect.poll(() => saved?.plan_data?.name).toBe("Treino editado");
  expect(saved.owner_id).toBe(accountIds.a);
  await page.getByRole("button", { name: "Iniciar treino com esta ficha" }).click();
  await expect(page.getByRole("button", { name: "Finalizar treino" })).toBeVisible();
});

test("Amigos no Essencial mostra pedidos, comparação e batalha", async ({page, context})=>{
  await page.setViewportSize({width:375,height:812});
  await page.clock.setFixedTime(new Date("2026-12-12T12:00:00Z"));
  const people=["Lia","Bia","Nina","Mel"].map((username,id)=>({id:String(id+1),username}));
  await context.route(authHost+"/**", async route=>{
    const path = new URL(route.request().url()).pathname;
    if(route.request().method()==="OPTIONS") return route.fulfill({status:204,headers});
    const fixtures={
      "/auth/v1/token":session("a"),
      "/rest/v1/friendships":people.map(({id},i)=>({id,requester_id:accountIds.a,receiver_id:id,status:i===3?"pending":"accepted"})),
      "/rest/v1/profiles":people,
      "/rest/v1/battles":[{id:"sample",type:"total",challenger_id:accountIds.a,opponent_id:"1",ends_at:"2026-12-18T12:00:00Z"}]
    };
    return route.fulfill({json:fixtures[path]||[],headers});
  });
  await page.goto("/");
  await login(page,"a");
  await page.getByRole("navigation").getByText("Amigos").click();
  await expect(page.getByText("Treinos concluídos",{exact:false})).toBeVisible();
  await expect(page.getByText("Comparar ›")).toHaveCount(3);
  if(process.env.CAPTURE) await page.screenshot({path:process.env.CAPTURE+"/Amigos.png"});
  await page.getByText(/Pedidos enviados/).click();
  await expect(page.getByText("@Mel")).toBeVisible();
  await page.getByRole("button",{name:"Batalhas",exact:true}).click();
  await expect(page.getByText("Treinos concluídos",{exact:false})).toBeVisible();
});

test("participa de um clube, publica check-in sem foto e vê a meta",async({page,context})=>{
  await page.setViewportSize({width:375,height:812});
  let joined=false,checked=false;
  await context.route(authHost+"/**",async route=>{
    const request=route.request(),path=new URL(request.url()).pathname;
    if(request.method()==="OPTIONS")return route.fulfill({status:204,headers});
    if(path==="/auth/v1/token")return route.fulfill({json:session("a"),headers});
    if(path==="/rest/v1/rpc/pumpi_club"){
      const {action,args}=request.postDataJSON();
      if(action==="list")return route.fulfill({json:[],headers});
      if(action==="join")joined=args.code==="teste"&&args.nickname==="Lia";
      if(action==="checkin")checked=joined&&args.club==="c1"&&args.photo===null;
      return route.fulfill({headers,json:{
        id:"c1",title:"Clube do treino",owner:false,today:"2026-12-16",ends:"2027-01-12",points:2,goal:12,
        members:[{nickname:"Lia",mine:true,week:checked?1:0,total:checked?1:0,month:checked?1:0,target:5,checked},{nickname:"Bia",week:2,total:4,month:4,target:4}],
        posts:checked?[{id:"p1",nickname:"Lia",day:"2026-12-16",likes:0,mine:true}]:[]
      }});
    }
    return route.fulfill({json:[],headers});
  });
  await page.goto("/");
  await login(page,"a");
  await page.getByRole("navigation").getByText("Amigos").click();
  await page.getByRole("button",{name:"Clubes"}).click();
  await page.getByText("Entrar com código").click();
  await page.getByLabel("Código de convite").fill("teste");
  await page.getByLabel("Apelido no ranking").fill("Lia");
  await page.getByText("Participar").click();
  await page.getByText("Publicar check-in").click();
  await expect(page.getByText("Check-in de hoje registrado")).toBeVisible();
  await expect(page.getByText("Meta do grupo · 10 / 12 pts")).toBeVisible();
  await expect(page.getByText("Convidar por código")).toHaveCount(0);
  if(process.env.CAPTURE)await page.screenshot({path:process.env.CAPTURE+"/Clube.png"});
});

for (const provider of ["google", "apple"]) {
  test("login PKCE a partir do modo local com " + provider, async ({ page, context }) => {
    let verified = false;
    await context.route(authHost + "/**", async route => {
      const req = route.request();
      const { pathname, searchParams } = new URL(req.url());
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (pathname === "/auth/v1/settings")
        return route.fulfill({ headers, json: { external: { [provider]: true } } });
      if (pathname === "/auth/v1/authorize") {
        expect(searchParams.get("provider")).toBe(provider);
        expect(searchParams.get("code_challenge")).toBeTruthy();
        const redirect = new URL(searchParams.get("redirect_to"));
        expect(redirect.searchParams.get("oauth")).toBe(provider);
        redirect.searchParams.set("code", "test-code");
        return route.fulfill({ status: 302, headers: { location: redirect.href } });
      }
      if (pathname === "/auth/v1/token") {
        const body = req.postDataJSON();
        verified = searchParams.get("grant_type") === "pkce" && body.auth_code === "test-code" && !!body.code_verifier;
        return route.fulfill({ headers, json: session("a") });
      }
      return route.fulfill({ headers, json: [] });
    });
    await page.goto("/");
    await page.getByText("Usar sem conta").click();
    await page.getByRole("button", { name: /Perfil/ }).click();
    await page.getByText("Entrar em uma conta").click();
    await page.getByText(provider === "google" ? "Continuar com Google" : "Continuar com Apple").click();
    await expect(page.getByRole("button", { name: /Perfil/ })).toBeVisible();
    expect(verified).toBe(true);
    expect(new URL(page.url()).search).toBe("");
    await page.getByRole("button", { name: /Perfil/ }).click();
    await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
  });
}

test("cancelamento mantém acesso por senha e uso local", async ({ page }) => {
  await page.goto("/?oauth=apple#error=access_denied");
  await expect(page.getByText(/Login não concluído/)).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  await expect(page.getByRole("button", { name: "Entrar na conta" })).toBeEnabled();
  await page.getByText("Usar sem conta").click();
  await expect(page.getByRole("button", { name: /Fichas/ })).toBeVisible();
});
