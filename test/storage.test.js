import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { createIndexedDatabase } from "../src/lib/localDatabase.js";
import { createWorkoutStore, DEVICE_SCOPE, LEGACY_BACKUP, preserveLegacy } from "../src/lib/storage.js";
import { flushOutbox, fetchAllPages } from "../src/lib/outbox.js";

const setup = () => createIndexedDatabase(new IDBFactory());
const accountA = "user-a";
const accountB = "user-b";
const workout = (id, fields = {}) => ({ id, status: "done", lower: [], upper: [], ...fields });

test("persiste treino e operação na mesma transação e isola contas e modo local", async () => {
  const factory = new IDBFactory();
  const a = createWorkoutStore(createIndexedDatabase(factory), accountA);
  await Promise.all([
    a.commit("sessions", 1, workout(1)),
    a.commit("sessions", 2, workout(2)),
  ]);
  const database = createIndexedDatabase(factory);
  const restored = await createWorkoutStore(database, accountA).read();
  assert.deepEqual(restored.sessions.map(({ id }) => id), [2, 1]);
  assert.equal(restored.outbox.length, 2);
  assert.equal((await createWorkoutStore(database, accountB).read()).sessions.length, 0);

  const device = createWorkoutStore(database, DEVICE_SCOPE);
  await device.commit("plans", "local", { id: "local", name: "Ficha" });
  assert.equal((await device.read()).outbox.length, 0);
  assert.equal((await a.read()).plans.length, 0);
});

test("aborta escrita com falha de serialização sem publicar alteração parcial", async () => {
  const store = createWorkoutStore(setup(), accountA);
  await store.commit("sessions", 1, workout(1));
  await assert.rejects(store.commit("sessions", 2, workout(2, { broken: () => {} })));
  const state = await store.read();
  assert.deepEqual(state.sessions.map(({ id }) => id), [1]);
  assert.equal(state.outbox.length, 1);
});

test("falha, confirmação ausente e perda de autenticação retêm a fila", async () => {
  const store = createWorkoutStore(setup(), accountA);
  await store.commit("sessions", 1, workout(1));
  await store.commit("sessions", 2, workout(2));
  const collections = ["sessions"];

  assert.equal(await flushOutbox(store, async () => { throw Error("Servidor indisponível"); }, collections, () => true), false);
  assert.equal(await flushOutbox(store, async () => false, collections, () => true), false);
  assert.equal(await flushOutbox(store, async () => assert.fail(), collections, () => false), false);
  assert.equal((await store.read()).outbox.length, 2);

  assert.equal(await flushOutbox(store, async ({ id }) => id === "1", collections, () => true), false);
  assert.deepEqual((await store.read()).outbox.map(({ id }) => id), ["2"]);
  assert.equal(await flushOutbox(store, async () => true, collections, () => true), true);
  assert.equal((await store.read()).outbox.length, 0);
  assert.equal((await store.read()).sessions.length, 2);
});

test("um envio em andamento não descarta edição posterior nem permite ressuscitar exclusão", async () => {
  const store = createWorkoutStore(setup(), accountA);
  await store.commit("sessions", 1, workout(1));
  await flushOutbox(store, async () => {
    await store.commit("sessions", 1, null);
    return true;
  }, ["sessions"], () => true);
  assert.equal((await store.read()).outbox[0].value, null);
  await flushOutbox(store, async () => true, ["sessions"], () => true);
  const merged = await store.mergeRemote({ sessions: [workout(1)] });
  assert.equal(merged.sessions.length, 0);
  assert.equal(merged.outbox.length, 0);
});

test("uma falha em fichas mantém a operação e histórico sincronizado", async () => {
  const store = createWorkoutStore(setup(), accountA);
  await store.commit("plans", "plan", { id: "plan", name: "Local" });
  await store.commit("sessions", 1, workout(1));
  assert.equal(await flushOutbox(store, async ({ collection }) => collection === "sessions", ["plans", "sessions"], () => true), false);
  const remote = [{ id: "plan", data: { id: "plan", name: "Remota" }, version: Date.now() + 1000 }];
  const snapshot = await store.mergeRemote({ sessions: [], plans: remote });
  assert.equal(snapshot.plans[0].name, "Local");
  assert.deepEqual(snapshot.outbox.map(({ collection }) => collection), ["plans"]);
});

test("importa páginas acima de 150 incluindo resposta menor que o limite", async () => {
  const rows = Array.from({ length: 251 }, (_, index) => ({ id: index }));
  const seen = await fetchAllPages(async (cursor, limit) => rows.filter(({ id }) => cursor === undefined || id > cursor)
    .slice(0, Math.min(75, limit)));
  assert.deepEqual(seen, rows);
});

test("preserva dados legados válidos ou corrompidos em backup sem atribuir titularidade", async () => {
  const database = setup();
  const legacy = new Map([
    ["pumpi_v1", '{"sessions":[{"id":123}]}'],
    ["pumpi_workout_plans", "{"],
    ["pumpi_pending_sync", "[123]"],
    ["pumpi_auth", "credencial-não-copiada"],
  ]);
  const storage = { getItem: (key) => legacy.get(key) ?? null };
  await preserveLegacy(database, storage);
  const backup = await database.read(LEGACY_BACKUP);
  assert.equal(backup.valid.pumpi_v1, true);
  assert.equal(backup.valid.pumpi_workout_plans, false);
  assert.equal(backup.entries.pumpi_workout_plans, "{");
  assert.equal(backup.entries.pumpi_auth, undefined);
  assert.equal((await createWorkoutStore(database, accountA).read()).sessions.length, 0);
  legacy.set("pumpi_v1", "{}");
  await preserveLegacy(database, storage);
  assert.deepEqual(await database.read(LEGACY_BACKUP), backup);
});
