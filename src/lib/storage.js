import { mergeSessions, sortSessions } from "./sessionHistory.js";

export const DEVICE_SCOPE = "device";
export const ACCOUNT_SELECTION = "selection";
export const LEGACY_BACKUP = "legacy-v1";

export const DEFAULT_WORKOUT_DAYS = [1, 2, 3, 4, 5];
export const DEFAULT_NOTIFICATION_SETTINGS = {
  enabled: false,
  hour: "19:00",
  days: DEFAULT_WORKOUT_DAYS,
  remindIfNoWorkout: true,
  streakReminder: true,
};

const legacyKeys = [
  "pumpi_v1", "pumpi_pending_sync", "pumpi_deleted_sessions",
  "pumpi_workout_days", "pumpi_friends_cache", "pumpi_workout_plans",
  "pumpi_notification_settings",
];

export function validateLegacy(entries) {
  const id = (value) => (typeof value === "string" && value.trim().length > 0) || Number.isSafeInteger(value);
  const workouts = (value) => Array.isArray(value) && value.every((row) =>
    row && id(row.id) && ["lower", "upper"].every((group) => row[group] == null || Array.isArray(row[group]))
  );
  const definitions = {
    pumpi_v1: (value) => workouts(value?.sessions),
    pumpi_pending_sync: (value) => Array.isArray(value) && value.every(id),
    pumpi_deleted_sessions: (value) => Array.isArray(value) && value.every(id),
    pumpi_workout_days: (value) => Array.isArray(value) && value.every((day) => Number.isInteger(day) && day >= 0 && day <= 6),
    pumpi_workout_plans: workouts,
    pumpi_friends_cache: (value) => value === null || (typeof value === "object" && !Array.isArray(value)),
    pumpi_notification_settings: (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value),
  };
  return Object.fromEntries(Object.entries(entries).map(([key, raw]) => {
    try {
      return [key, definitions[key]?.(JSON.parse(raw)) === true];
    } catch {
      return [key, false];
    }
  }));
}

export async function preserveLegacy(database, storage) {
  const entries = {};
  for (const key of legacyKeys) {
    const raw = storage.getItem(key);
    if (raw !== null) entries[key] = raw;
  }
  if (!Object.keys(entries).length) return;
  await database.update(LEGACY_BACKUP, (existing) => existing ?? {
    version: 1,
    capturedAt: new Date().toISOString(),
    entries,
    valid: validateLegacy(entries),
  });
}

const empty = () => ({
  sessions: [], plans: [], outbox: [], deletedSessions: {}, deletedPlans: {},
  preferences: {}, friends: null,
});

function replace(items, id, value) {
  const remaining = items.filter((item) => String(item.id) !== id);
  return value ? [value, ...remaining] : remaining;
}

// A matching authenticated session ties the old template to the account.
// Never infer ownership from the selected account or a template ID alone.
function linkedPlans(backup, sessions) {
  if (!backup?.valid?.pumpi_workout_plans) return [];
  const plans = JSON.parse(backup.entries.pumpi_workout_plans);
  return plans.filter((plan) => {
    if (!Number.isSafeInteger(plan.id) || typeof plan.name !== "string" ||
        !plan.name.trim() || typeof plan.description !== "string") return false;
    const groups = [plan.lower, plan.upper];
    if (!groups.every(Array.isArray)) return false;
    const items = groups.flat();
    if (!items.length || !items.every((item) => typeof item?.machine === "string" && item.machine.trim() &&
        ["weight", "reps", "series", "rp"].every((field) =>
          item[field] == null || ["string", "number"].includes(typeof item[field])))) return false;
    return sessions.some((session) =>
      session.fromTemplate && session.templateId === plan.id && session.templateName === plan.name &&
      ["lower", "upper"].every((group) =>
        session[group]?.length === plan[group].length &&
        plan[group].every((exercise, index) => session[group][index]?.machine === exercise.machine)
      )
    );
  });
}

export function createWorkoutStore(database, scope, newId = () => crypto.randomUUID()) {
  const key = `workouts:${scope}`;
  const read = async () => (await database.read(key)) ?? empty();
  const update = (change) => database.update(key, (state) => change(state ?? empty()));

  function commit(collection, itemId, value) {
    const id = String(itemId);
    const deleted = collection === "sessions" ? "deletedSessions" : "deletedPlans";
    const operationKey = newId();

    return update((state) => {
      const previous = state[collection].find((item) => String(item.id) === id);
      const version = Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1, (state[deleted][id] ?? 0) + 1);
      const record = value ? { ...value, updatedAt: version } : null;
      const operation = { key: operationKey, collection, id, value: record, version };
      const items = replace(state[collection], id, record);
      const tombstones = { ...state[deleted], [id]: value ? null : operation.version };
      if (value) delete tombstones[id];
      return {
        ...state,
        [collection]: collection === "sessions" ? sortSessions(items) : items,
        [deleted]: tombstones,
        outbox: scope === DEVICE_SCOPE ? state.outbox : [...state.outbox, operation],
      };
    });
  }

  async function mergeRemote({ sessions, plans }) {
    const linked = scope !== DEVICE_SCOPE && plans && sessions.length
      ? linkedPlans(await database.read(LEGACY_BACKUP), sessions)
      : [];
    return update((state) => {
      const pendingSessions = new Set(state.outbox.filter((op) => op.collection === "sessions").map((op) => op.id));
      const available = sessions.filter((item) => !state.deletedSessions[item.id] && !pendingSessions.has(String(item.id)));
      const local = state.sessions.filter((item) => !state.deletedSessions[item.id]);
      const merged = { ...state, sessions: mergeSessions(available, local) };

      if (plans) {
        const pendingPlans = new Set(state.outbox.filter((op) => op.collection === "plans").map((op) => op.id));
        for (const row of plans) {
          const current = merged.plans.find((plan) => String(plan.id) === row.id);
          if (pendingPlans.has(row.id) || (current?.updatedAt ?? 0) > row.version ||
              (merged.deletedPlans[row.id] ?? 0) > row.version) continue;
          merged.plans = replace(merged.plans, row.id, row.data);
          if (!row.data) merged.deletedPlans = { ...merged.deletedPlans, [row.id]: row.version };
        }
      }
      for (const plan of linked) {
        const id = "legacy-" + plan.id;
        if (merged.deletedPlans[id] || merged.plans.some((item) =>
          String(item.id) === id || String(item.id) === String(plan.id))) continue;
        // Preserve local plans on this browser until the owner edits them.
        merged.plans.push({ ...plan, id, updatedAt: 0 });
      }
      return merged;
    });
  }

  return {
    read,
    commit,
    mergeRemote,
    acknowledge: (key) => update((state) => ({
      ...state, outbox: state.outbox.filter((operation) => operation.key !== key),
    })),
    savePreference: (name, value) => update((state) => ({
      ...state, preferences: { ...state.preferences, [name]: value },
    })),
    saveFriends: (friends) => update((state) => ({ ...state, friends })),
  };
}
