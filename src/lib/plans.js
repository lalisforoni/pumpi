import { templateExercise, setsOf } from "./sets.js";

export function cleanPlan(plan) {
  const text = (value, max = 120) => {
    if (
      !["string", "number"].includes(typeof value) ||
      String(value).length > max
    )
      throw Error("Texto inválido na ficha.");
    return String(value).trim();
  };
  function group(rows) {
    if (!Array.isArray(rows) || rows.length > 80)
      throw Error("Grupo de exercícios inválido.");
    return rows.map((ex) => {
      const machine = text(ex.machine);
      if (
        !machine ||
        !Array.isArray(ex.sets) ||
        !ex.sets.length ||
        ex.sets.length > 100
      )
        throw Error("Confira o exercício e suas séries.");
      return templateExercise({
        machine,
        sets: ex.sets.map((s) => ({
          warm: s.warm === true,
          weight: text(s.weight ?? "", 24),
          reps: text(s.reps ?? "", 20),
          rp: text(s.rp ?? "", 20),
        })),
      });
    });
  }
  const name = text(plan.name),
    lower = group(plan.lower),
    upper = group(plan.upper);
  if (!name || (!lower.length && !upper.length))
    throw Error("Informe o título e pelo menos um exercício.");
  return { name, lower, upper, description: text(plan.description ?? "", 600) };
}

export function portablePlan(plan) {
  const copy = cleanPlan({
    ...plan,
    lower: plan.lower.map(templateExercise),
    upper: plan.upper.map(templateExercise),
  });
  const exportGroup = (rows) =>
    rows.map((ex) => ({
      machine: ex.machine,
      sets: setsOf(ex).map(({ weight, reps, rp, warm }) => ({
        weight,
        reps,
        rp,
        warm,
      })),
    }));
  return {
    name: copy.name,
    description: copy.description,
    lower: exportGroup(copy.lower),
    upper: exportGroup(copy.upper),
  };
}

export function parsePlan(raw, title) {
  if (raw.length > 80000) throw Error("Envie uma ficha por vez.");
  if (raw.trim().startsWith("{"))
    return { plan: cleanPlan(JSON.parse(raw)), ignored: [] };
  const plan = { name: title, lower: [], upper: [] },
    ignored = [];
  let group;
  for (const line of raw
    .split(/\r?\n/)
    .map((s) => s.replace(/[|*]/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean)) {
    if (/^(inferiores|lower)[: ]?$/i.test(line)) {
      group = "lower";
      continue;
    }
    if (/^(superiores|upper)[: ]?$/i.test(line)) {
      group = "upper";
      continue;
    }
    const parts = [
      ...line.matchAll(/(\d{1,2})\s*[x×]\s*(\d{1,3}(?:\s*[-a]\s*\d+)?)\b/gi),
    ];
    if (!parts.length || parts.some((p) => +p[1] < 1)) {
      ignored.push(line);
      continue;
    }
    const name = line
      .slice(0, parts[0].index)
      .replace(/^[•\-\s]+|[\s:–+-]+$|aquecimento/gi, "")
      .trim();
    if (!name) {
      ignored.push(line);
      continue;
    }
    const target =
      group ||
      (/agacha|perna|flexora|extensora|leg press|pélvica|stiff|panturrilha|glúteo|abdutor|adutor|afundo|hip thrust/i.test(
        name,
      )
        ? "lower"
        : "upper");
    if (parts.reduce((total, p) => total + Number(p[1]), 0) > 100)
      throw Error("Confira o número de séries.");
    const sets = parts.flatMap((p, i) => {
      const rest = line.slice(p.index + p[0].length, parts[i + 1]?.index);
      const weight =
        rest.match(
          /(\d+(?:[,.]\d+)?(?:\s*(?:a|-)\s*\d+(?:[,.]\d+)?)?)\s*kg/i,
        )?.[1] || "";
      const warm =
        /aquec/i.test(rest) || (!i && /aquec/i.test(line.slice(0, p.index)));
      return Array.from({ length: +p[1] }, () => ({
        warm,
        weight,
        reps: p[2],
      }));
    });
    plan[target].push({ machine: name, sets });
  }
  return { plan: cleanPlan(plan), ignored };
}
