import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://nibdvppatasucybzfzet.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5pYmR2cHBhdGFzdWN5YnpmemV0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg5NDI1NTUsImV4cCI6MjA5NDUxODU1NX0.H4lPCHC-bdlrf1JEXzWd1x-kzHeSdpFq6UFIepjhGUk";

// Keep the published web client's public anon configuration on Vercel.
const configuredUrl = import.meta.env.VITE_SUPABASE_URL;
const configuredKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const usePublishedProject = location.hostname === "pumpi-two.vercel.app" ||
  (!configuredUrl && location.hostname.endsWith(".vercel.app"));
const url = usePublishedProject ? SUPABASE_URL : configuredUrl;
const key = usePublishedProject ? SUPABASE_KEY : configuredKey;
const storageKey = "pumpi_auth";

export const plansSyncEnabled = url === SUPABASE_URL || import.meta.env.VITE_PUMPI_PLANS_SYNC === "true";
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
