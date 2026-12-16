import { useState } from "react";
import { Check, Ellipsis, Trash2, ChevronDown } from "lucide-react";
import { setsOf, withSets } from "../lib/sets";
import ExerciseRow from "./ExerciseRow";
import "./training.css";

export default function SetRow({
  exercise: ex,
  previous = [],
  plan = false,
  onMove,
  onReplace,
  onChange,
  onDelete,
  onShowHistory,
  readonly,
  theme,
  memory,
  onMemory,
}) {
  const [menu, setMenu] = useState(false);
  const [settings, setSettings] = useState(false);
  const [note, setNote] = useState("");
  if (readonly && !ex.sets)
    return (
      <ExerciseRow
        {...{
          exercise: ex,
          onChange,
          onDelete,
          onShowHistory,
          readonly,
          theme,
        }}
      />
    );
  const sets = setsOf(ex);
  const save = (rows) => onChange(withSets(ex, rows, plan));
  const change = (i, values) =>
    save(sets.map((row, j) => (j === i ? { ...row, ...values } : row)));
  const append = (warm) => {
    const last = sets.filter((s) => !!s.warm === warm).at(-1);
    const row = {
      warm,
      done: false,
      weight: last?.weight ?? "",
      reps: last?.reps ?? "",
      rp: last?.rp ?? "",
    };
    save(warm ? [row, ...sets] : [...sets, row]);
  };
  return (
    <article className="set-card">
      <div className="spread">
        <strong>{ex.machine}</strong>
        {!readonly && (
          <button
            aria-label={"Opções de " + ex.machine}
            aria-expanded={menu}
            onClick={() => {
              setMenu(!menu);
              setSettings(false);
            }}
          >
            <Ellipsis />
          </button>
        )}
      </div>
      {ex.replaced && <small>Hoje no lugar de {ex.replaced}</small>}
      {menu && !readonly && (
        <div className="set-menu">
          {onReplace && (
            <button
              disabled={sets.some((s) => s.done)}
              onClick={() => {
                setMenu(false);
                onReplace();
              }}
            >
              Máquina ocupada · Trocar
            </button>
          )}
          {onMove && (
            <>
              <button onClick={() => onMove(-1)}>Subir</button>
              <button onClick={() => onMove(1)}>Descer</button>
              <button
                onClick={() => {
                  setMenu(false);
                  onMove(Infinity);
                }}
              >
                Fazer depois
              </button>
              <button
                disabled={sets.some((s) => s.done)}
                onClick={() => {
                  setMenu(false);
                  onChange({ ...ex, skipped: !ex.skipped });
                }}
              >
                {ex.skipped ? "Retomar" : "Pular hoje"}
              </button>
            </>
          )}
          {onMemory && (
            <button
              onClick={() => {
                setSettings(!settings);
                setNote(typeof memory === "string" ? memory : "");
              }}
            >
              Regulagens
            </button>
          )}
          <button
            onClick={() => {
              if (confirm("Remover este exercício?")) onDelete();
            }}
          >
            Remover
          </button>
          {settings && (
            <div>
              <textarea
                aria-label="Regulagens"
                maxLength={400}
                placeholder="Academia, banco, apoio…"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <button
                onClick={async () => {
                  if (await onMemory(note)) {
                    setMenu(false);
                    setSettings(false);
                  }
                }}
              >
                Salvar neste aparelho
              </button>
            </div>
          )}
        </div>
      )}
      {ex.skipped ? (
        <small>Pulado neste treino</small>
      ) : (
        <>
          <div className="set-table">
            <small>Série</small>
            <small>{plan ? "Tipo" : "Anterior"}</small>
            <small>Kg</small>
            <small>Reps</small>
            <span />
            {sets.map((row, i) => {
              const n = sets
                .slice(0, i + 1)
                .filter((s) => !!s.warm === !!row.warm).length;
              const prev = previous.filter((s) => !!s.warm === !!row.warm)[
                n - 1
              ];
              const name = (row.warm ? "Aquecimento " : "Série ") + n;
              return (
                <div key={i} className="set-fields" data-done={row.done}>
                  <button
                    className="kind"
                    disabled={readonly}
                    aria-label={name + " · alterar tipo"}
                    onClick={() => change(i, { warm: !row.warm })}
                  >
                    {row.warm ? "A" + n : n}
                    <ChevronDown size={12} />
                  </button>
                  <small>
                    {plan
                      ? row.warm
                        ? "Aquec."
                        : "Efetiva"
                      : prev
                        ? [prev.weight, prev.reps]
                            .filter((v) => v !== "" && v != null)
                            .join(" × ") || "—"
                        : "—"}
                  </small>
                  <input
                    aria-label={name + " carga"}
                    placeholder="kg"
                    inputMode="decimal"
                    maxLength={12}
                    disabled={readonly}
                    value={row.weight ?? ""}
                    onChange={(e) => change(i, { weight: e.target.value })}
                  />
                  <input
                    aria-label={name + " repetições"}
                    placeholder="rep"
                    inputMode="numeric"
                    maxLength={10}
                    disabled={readonly}
                    value={row.reps ?? ""}
                    onChange={(e) => change(i, { reps: e.target.value })}
                  />
                  {(plan || menu) && !readonly ? (
                    <button
                      aria-label={"Remover " + name}
                      disabled={sets.length === 1}
                      onClick={() => {
                        if (!row.done || confirm("Remover série concluída?"))
                          save(sets.filter((_, j) => j !== i));
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  ) : (
                    <button
                      className="set-check"
                      aria-label={"Concluir " + name}
                      aria-pressed={!!row.done}
                      disabled={readonly}
                      onClick={() =>
                        change(i, {
                          done: !row.done,
                          date: new Date().toISOString(),
                        })
                      }
                    >
                      {row.done ? <Check size={17} /> : null}
                    </button>
                  )}
                  {(menu || row.rp) && (
                    <label className="set-rp">
                      RP · {name}
                      <input
                        value={row.rp || ""}
                        disabled={readonly}
                        type="number"
                        onChange={(e) => change(i, { rp: e.target.value })}
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
          {!readonly && (
            <div className="set-actions">
              <button
                disabled={sets.length >= 100}
                onClick={() => append(true)}
              >
                + Aquecimento
              </button>
              <button
                disabled={sets.length >= 100}
                onClick={() => append(false)}
              >
                + Série
              </button>
            </div>
          )}
          {onShowHistory && (
            <button className="see-history" onClick={onShowHistory}>
              Ver evolução
            </button>
          )}
        </>
      )}
    </article>
  );
}
