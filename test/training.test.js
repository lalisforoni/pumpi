import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanPlan, parsePlan, portablePlan } from "../src/lib/plans.js";
import {
  exerciseVolume,
  previousExercise,
  templateExercise,
  withSets,
} from "../src/lib/sets.js";

test("ficha em texto mantém o aquecimento separado e permite compartilhar só a prescrição", () => {
  const { plan, ignored } = parsePlan(
    "Treino A\nLeg press 1 × 15 aquecimento + 3 × 12 40 kg\nRosca direta 3x12 4,5 kg",
    "A",
  );
  assert.deepEqual(ignored, ["Treino A"]);
  assert.equal(plan.lower[0].sets.length, 4);
  assert.equal(plan.lower[0].series, "3");
  assert.equal(plan.lower[0].sets[0].warm, true);
  assert.equal(plan.upper[0].sets[0].weight, "4,5");
  const ex = plan.lower[0];
  ex.weightHistory = [{ date: "confidencial" }];
  ex.extra = "confidencial";
  ex.sets[0].done = true;
  const raw = JSON.stringify(portablePlan(plan));
  assert(!raw.includes("confidencial"));
  const copy = parsePlan(raw, "").plan;
  assert.notEqual(copy.lower[0].id, ex.id);
  assert.equal(copy.lower[0].sets[0].done, false);
  assert.throws(() =>
    cleanPlan({ ...copy, upper: [{ machine: "A", sets: [] }] }),
  );
});

test("séries repetidas não se perdem e aquecimento não aumenta recordes ou volume", () => {
  const ex = templateExercise({
    machine: "Supino",
    weight: 20,
    series: 3,
    reps: 10,
  });
  const rows = ex.sets.map((s, i) => ({
    ...s,
    done: true,
    warm: i === 0,
    date: i,
  }));
  const updated = withSets(ex, rows);
  assert.equal(updated.weightHistory.length, 2);
  assert.equal(exerciseVolume(updated), 40);
  assert.equal(exerciseVolume({ ...updated, skipped: true }), 0);
  assert.equal(exerciseVolume({ weight: 20, series: 3 }), 60);
  assert.equal(withSets(updated, rows).weightHistory.length, 2);
  assert.equal(
    previousExercise([{ id: 1, status: "done", upper: [updated] }], "Supino", 2)
      .length,
    3,
  );
  assert.equal(ex.sets[0].done, false);
});
