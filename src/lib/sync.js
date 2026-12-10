import { fetchAllPages, flushOutbox } from "./outbox.js";
import { supabase, plansSyncEnabled } from "./supabase.js";

export async function syncWorkouts(store, uid, canSend, onSnapshot) {
  const collections = plansSyncEnabled ? ["sessions", "plans"] : ["sessions"];
  const sync = async () => {
    if (!canSend()) return false;
    const ok = await flushOutbox(store, (operation) => send(operation, uid), collections, canSend);
    let sessions;
    let plans;
    let pullFailed = false;
    try {
      sessions = await pull("sessions", uid, "id,data,updated_at", canSend);
    } catch {
      pullFailed = true;
    }
    if (plansSyncEnabled) {
      try {
        plans = await pull("pumpi_workout_plans", uid, "id,data,version", canSend);
      } catch {
        pullFailed = true;
      }
    }
    if (!canSend()) return false;
    const state = await store.mergeRemote({
      sessions: (sessions ?? []).map((row) => ({
        ...row.data,
        id: row.id,
        updatedAt: row.data?.updatedAt || Date.parse(row.updated_at) || Number(row.id),
      })),
      plans,
    });
    onSnapshot(state);
    return ok && !pullFailed && state.outbox.length === 0;
  };

  if (navigator.locks) {
    return navigator.locks.request(`pumpi-sync:${uid}`, { ifAvailable: true }, (lock) =>
      lock ? sync() : null
    );
  }
  return sync();
}

async function pull(table, uid, columns, canSend) {
  return fetchAllPages(async (cursor, limit) => {
    if (!canSend()) throw new Error("Conta desconectada");
    let query = supabase.from(table).select(columns).eq("user_id", uid).order("id").limit(limit);
    if (cursor !== undefined) query = query.gt("id", cursor);
    const { data, error } = await query.abortSignal(AbortSignal.timeout(8000));
    if (error) throw error;
    return data;
  });
}

async function send({ collection, id, value, version }, uid) {
  if (collection === "plans") {
    const { data, error } = await supabase.rpc("pumpi_apply_workout_plan", {
      plan_id: id, plan_data: value, plan_version: version, owner_id: uid,
    }).abortSignal(AbortSignal.timeout(8000));
    if (error) throw error;
    return data === true;
  }

  if (!value) {
    const { error } = await supabase.from("sessions").delete().eq("id", Number(id)).eq("user_id", uid)
      .abortSignal(AbortSignal.timeout(8000));
    if (error) throw error;
    // PostgREST can report success for a DELETE hidden by RLS. Verify absence.
    const { data, error: readError } = await supabase.from("sessions").select("id")
      .eq("id", Number(id)).eq("user_id", uid).maybeSingle().abortSignal(AbortSignal.timeout(8000));
    if (readError) throw readError;
    return data === null;
  }

  const numericId = Number(id);
  const { data, error } = await supabase.from("sessions")
    .upsert({ id: numericId, user_id: uid, data: value }, { onConflict: "id" })
    .select("id,user_id").single().abortSignal(AbortSignal.timeout(8000));
  if (error) throw error;
  return String(data?.id) === id && data?.user_id === uid;
}
