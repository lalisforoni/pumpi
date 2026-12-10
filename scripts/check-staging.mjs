import { createClient } from "@supabase/supabase-js";

async function main() {
  const ref = process.env.PUMPI_STAGING_PROJECT_REF;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  const url = process.env.VITE_SUPABASE_URL;
  const accounts = ["A", "B"].map((name) => ({
    name,
    email: process.env[`PUMPI_STAGING_${name}_EMAIL`],
    password: process.env[`PUMPI_STAGING_${name}_PASSWORD`],
  }));
  if (!ref || !key || !url || accounts.some(({ email, password }) => !email || !password)) {
    throw new Error("Configure a referência, a URL, a chave pública e as duas contas de homologação.");
  }
  if (!/^[a-z0-9]{20}$/.test(ref) || url.replace(/\/$/, "") !== `https://${ref}.supabase.co`) {
    throw new Error("A URL do Supabase deve corresponder à referência explícita do projeto de homologação.");
  }
  if (accounts[0].email.trim().toLowerCase() === accounts[1].email.trim().toLowerCase()) {
    throw new Error("As duas contas de homologação devem ser distintas.");
  }
  let role;
  if (!key.startsWith("sb_publishable_")) {
    try {
      role = JSON.parse(Buffer.from(key.split(".")[1], "base64url")).role;
    } catch {
      // Invalid formats fail the public-key check below.
    }
    if (role !== "anon") throw new Error("Use uma chave pública publishable ou anon.");
  }

  const tables = [
    ["sessions", "id,user_id,data,updated_at"],
    ["profiles", "id,username,email"],
    ["friendships", "id,requester_id,receiver_id,status"],
    ["battles", "id"],
  ];
  if (process.env.VITE_PUMPI_PLANS_SYNC === "true") {
    tables.push(["pumpi_workout_plans", "id,user_id,data,version"]);
  }
  const users = new Set();
  for (const { name, email, password } of accounts) {
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(10000) }) },
    });
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error || !data.user || !data.session) throw new Error(`Conta ${name}: login falhou.`);
    if (users.has(data.user.id)) throw new Error("Os logins resolveram para a mesma conta.");
    users.add(data.user.id);
    for (const [table, columns] of tables) {
      const { error } = await client.from(table).select(columns, { head: true }).limit(1);
      if (error) throw new Error(`Conta ${name}: falha na leitura de ${table}.`);
    }
    console.log(`Conta ${name}: login e consultas básicas OK.`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error && /^(Configure|A URL|As duas|Use uma|Conta |Os logins)/.test(error.message)
    ? error.message : "A verificação não pôde ser concluída.");
  process.exitCode = 1;
});
