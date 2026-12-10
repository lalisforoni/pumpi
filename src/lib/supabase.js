import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const storageKey = "pumpi_auth";

export const plansSyncEnabled = import.meta.env.VITE_PUMPI_PLANS_SYNC === "true";
export const supabase = url && key ? createClient(url, key, {
  auth: { storageKey, flowType: "pkce" },
  global: {
    fetch: (input, options = {}) => {
      const timeout = AbortSignal.timeout(10000);
      const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
      return fetch(input, { ...options, signal });
    },
  },
}) : null;

export function forgetLocalAuth() {
  for (const storage of [localStorage, sessionStorage]) {
    storage.removeItem(storageKey);
    storage.removeItem(`${storageKey}-code-verifier`);
  }
}

export function requestPasswordReset(email) {
  const redirect = new URL(import.meta.env.BASE_URL, location.origin);
  redirect.searchParams.set("recovery", "1");
  return supabase.auth.resetPasswordForEmail(email, { redirectTo: redirect.href });
}

export const recoveryCodesEnabled = import.meta.env.VITE_PUMPI_RECOVERY_CODE === "true";

export function createRecoveryClient() {
  return url && key ? createClient(url, key, {
    auth: {
      storageKey: "pumpi-recovery",
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  }).auth : null;
}
