import { useEffect, useMemo, useState } from "react";
import Pumpi from "./Pumpi";
import LoginScreen from "./components/LoginScreen";
import { createIndexedDatabase } from "./lib/localDatabase";
import { ACCOUNT_SELECTION, DEVICE_SCOPE, createWorkoutStore, preserveLegacy } from "./lib/storage";
import { forgetLocalAuth, supabase, oauthResult } from "./lib/supabase";
import { getTimeTheme } from "./lib/themes";

const selectionChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel("pumpi-selection") : null;
const database = createIndexedDatabase(globalThis.indexedDB);
const recoveryLink = new URLSearchParams(location.search).has("recovery") ||
  new URLSearchParams(location.hash.slice(1)).get("type") === "recovery";

let recoveryReady = false;
let notifyRecovery;
if (recoveryLink) {
  supabase?.auth.onAuthStateChange((event) => {
    if (event === "PASSWORD_RECOVERY") {
      recoveryReady = true;
      notifyRecovery?.("ready");
    }
  });
}

export default function Workspace() {
  const [theme, setTheme] = useState(getTimeTheme);
  const [selection, setSelection] = useState(undefined);
  const [user, setUser] = useState(null);
  const [showLogin, setShowLogin] = useState(Boolean(oauthResult));
  const [oauthFailed, setOauthFailed] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState(null);
  const [recovery, setRecovery] = useState(recoveryLink ? recoveryReady ? "ready" : "waiting" : null);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState(false);
  const scope = selection?.scope;
  const store = useMemo(() => scope ? createWorkoutStore(database, scope) : null, [scope]);

  useEffect(() => {
    const timer = setInterval(() => setTheme(getTimeTheme()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (scope && !showLogin && !recovery) return;
    document.body.style.backgroundColor = theme.bg;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.bg);
  }, [theme, scope, showLogin, recovery]);

  async function select(nextScope) {
    const next = await database.update(ACCOUNT_SELECTION, () => ({ scope: nextScope }));
    setSelection(next);
    selectionChannel?.postMessage(next);
    setShowLogin(false);
  }

  useEffect(() => {
    function followSelection({ data }) {
      setUser((account) => account?.id === data.scope ? account : null);
      setSelection(data);
      setShowLogin(false);
    }
    selectionChannel?.addEventListener("message", followSelection);
    return () => selectionChannel?.removeEventListener("message", followSelection);
  }, []);

  useEffect(() => {
    if (!recoveryLink) return;
    notifyRecovery = setRecovery;
    if (recoveryReady) setRecovery("ready");
    return () => { notifyRecovery = undefined; };
  }, []);

  useEffect(() => {
    let alive = true;
    async function boot() {
      try {
        await preserveLegacy(database, localStorage);
        const saved = await database.read(ACCOUNT_SELECTION);
        const account = await oauthResult;
        if (!alive) return;
        if (account) await handleLogin(account);
        else {
          setOauthFailed(Boolean(oauthResult));
          setSelection(saved ?? null);
        }
      } catch {
        if (alive) setError(true);
      }
    }
    boot();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!supabase || selection === undefined) return;
    let alive = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!alive) return;
      if (event === "PASSWORD_RECOVERY") {
        setUser(null);
        setRecovery("ready");
        return;
      }
      if (recoveryLink) return;

      if (event === "SIGNED_OUT") {
        // A refresh failure must leave an already selected local workspace available.
        setUser(null);
        return;
      }
      if (!session?.user) return;

      if (selection?.scope === session.user.id) setUser(session.user);
      else setUser(null);
      if (event === "INITIAL_SESSION" && selection === null && !oauthResult) {
        handleLogin(session.user);
      }
    });
    return () => {
      alive = false;
      subscription.unsubscribe();
    };
  }, [selection]);

  async function handleLogin(account) {
    try {
      await select(account.id);
      setOauthFailed(false);
      setUser(account);
      const username = account.user_metadata?.username;
      if (username) {
        supabase.from("profiles").upsert({ id: account.id, email: account.email, username }, {
          onConflict: "id", ignoreDuplicates: true,
        }).then(() => {});
      }
    } catch {
      setError(true);
    }
  }

  async function logout() {
    setSigningOut(true);
    try {
      await select(null);
      setUser(null);
      setShowLogin(true);
      if (supabase && navigator.onLine) {
        await supabase.auth.signOut({ scope: "local" });
      }
    } catch {
      setError(true);
    } finally {
      forgetLocalAuth();
      setSigningOut(false);
    }
  }

  async function useDevice() {
    try {
      await select(DEVICE_SCOPE);
      setUser(null);
    } catch {
      setError(true);
    }
  }

  if (error) return <p role="alert">Armazenamento indisponível. Recarregue para tentar novamente.</p>;
  if (selection === undefined) return <p role="status">Carregando...</p>;

  if (recovery || recoveryEmail || !scope || showLogin) {
    return (
      <LoginScreen
        theme={theme}
        onLogin={handleLogin}
        oauthFailed={oauthFailed}
        signingOut={signingOut}
        onOffline={useDevice}
        onCancel={scope ? () => {
          setShowLogin(false);
          setRecoveryEmail(null);
        } : undefined}
        recoveryEmail={recoveryEmail}
        recovery={recovery}
        onRecoveryDone={async () => {
          await select(null);
          forgetLocalAuth();
          location.replace(import.meta.env.BASE_URL);
        }}
      />
    );
  }

  return (
    <Pumpi
      key={scope}
      theme={theme}
      store={store}
      user={user?.id === scope ? user : null}
      onAccount={scope === DEVICE_SCOPE || user?.id !== scope ? () => setShowLogin(true) : logout}
      onRecover={setRecoveryEmail}
      accountLabel={scope === DEVICE_SCOPE ? "Entrar em uma conta" : user?.id !== scope ? "Reconectar conta" : "Sair"}
      onLogout={scope !== DEVICE_SCOPE && user?.id !== scope ? logout : undefined}
    />
  );
}
