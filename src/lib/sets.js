export function setsOf(ex) {
  if (ex.sets?.length) return ex.sets;
  const count = Math.min(100, Math.max(1, parseInt(ex.series, 10) || 1));
  return Array.from({ length: count }, () => ({
    weight: ex.weight ?? "",
    reps: ex.reps ?? "",
    rp: ex.rp ?? "",
    warm: false,
    done: !!ex.completed,
  }));
}

export function withSets(ex, sets, plan = false) {
  const effective = sets.filter((s) => !s.warm);
  const sample =
    effective.filter((s) => s.done).at(-1) || effective[0] || sets[0];
  const history = (ex.weightHistory || []).filter((entry) => !entry.fromSet);
  const logged = sets.filter((s) => s.done && s.weight !== "" && !s.warm);
  return {
    ...ex,
    sets,
    weight: sample.weight,
    reps: sample.reps,
    rp: sample.rp,
    series: String(effective.length),
    completed: !plan && sets.every((s) => s.done),
    weightHistory: plan
      ? history
      : history.concat(
          logged.map((s) => ({
            fromSet: true,
            weight: s.weight,
            reps: s.reps,
            rp: s.rp,
            series: 1,
            date: s.date,
          })),
        ),
  };
}

export function exerciseVolume(ex) {
  if (ex.skipped) return 0;
  const kg = (v) => parseFloat(String(v).replace(",", ".")) || 0;
  return ex.sets?.length
    ? ex.sets.reduce(
        (total, s) => total + (s.done && !s.warm ? kg(s.weight) : 0),
        0,
      )
    : kg(ex.weight) * (parseFloat(ex.series) || 1);
}

export function templateExercise(ex) {
  const sets = setsOf(ex).map((s) => ({
    weight: s.weight ?? "",
    reps: s.reps ?? "",
    rp: s.rp ?? "",
    warm: !!s.warm,
    done: false,
  }));
  return withSets({ id: crypto.randomUUID(), machine: ex.machine }, sets, true);
}

export function previousExercise(sessions, machine, current) {
  const here = sessions.find((s) => String(s.id) === String(current));
  for (const session of sessions) {
    if (here && Date.parse(session.date) > Date.parse(here.date)) continue;
    if (session.status !== "done" || String(session.id) === String(current))
      continue;
    const ex = [...(session.lower || []), ...(session.upper || [])].find(
      (e) =>
        e.machine === machine &&
        !e.skipped &&
        (!e.sets || e.sets.some((s) => s.done)),
    );
    if (ex) return setsOf(ex).filter((s) => !ex.sets || s.done);
  }
  return [];
}
