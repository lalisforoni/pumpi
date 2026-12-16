import { sendFile } from "../lib/share";
import { useState } from "react";
import { parsePlan, portablePlan } from "../lib/plans";
import SetRow from "./SetRow";

export function SendPlan({ plan }) {
  const [error, setError] = useState("");
  return (
    <>
      <button
        className="feature-btn"
        onClick={() => {
          try {
            const copy = portablePlan(plan);
            sendFile(
              new File([JSON.stringify(copy)], "ficha.pumpi.json", {
                type: "application/json",
              }),
            );
          } catch {
            setError("Confira o título e os exercícios antes de compartilhar.");
          }
        }}
      >
        Compartilhar ficha com aluno
      </button>
      <small>
        Envia nome, descrição, exercícios e cargas da ficha. O aluno importa o
        arquivo em Fichas.
      </small>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export default function ImportPlan({ onCommit }) {
  const [open, show] = useState(false),
    [title, setTitle] = useState("Minha ficha"),
    [raw, setRaw] = useState("");
  const [draft, setDraft] = useState(null),
    [ignored, setIgnored] = useState([]),
    [error, setError] = useState(""),
    [busy, progress] = useState("");
  async function load(file) {
    if (!file) return;
    progress("Abrindo arquivo…");
    setError("");
    try {
      setRaw(await (await import("../lib/readPlan")).readPlan(file, progress));
    } catch (e) {
      setError(
        file.name.toLowerCase().endsWith(".csv")
          ? "Confira se o CSV contém um treino e as colunas exercício, séries, repetições e carga."
          : "Falha na leitura. Tente uma foto nítida, PDF de até 8 páginas ou cole o texto. Limite de 15 MB.",
      );
    } finally {
      progress("");
    }
  }
  function review() {
    setError("");
    try {
      const { plan, ignored } = parsePlan(raw, title);
      setDraft(plan);
      setIgnored(ignored);
    } catch {
      setError(
        "Não consegui montar a ficha. Confira o arquivo ou use o exemplo abaixo, com um exercício por linha.",
      );
    }
  }
  async function save() {
    progress("Salvando…");
    const id = crypto.randomUUID();
    const ok = await onCommit(id, {
      ...draft,
      id,
      name: draft.name.trim(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    progress("");
    if (ok) {
      show(false);
      setDraft(null);
      setRaw("");
      setTitle("Minha ficha");
      setError("");
    } else setError("Não foi possível salvar. Sua revisão continua aberta.");
  }
  if (!open)
    return (
      <button className="feature-btn" onClick={() => show(true)}>
        Importar ficha
      </button>
    );
  return (
    <section className="pump-panel">
      <div className="spread">
        <b>{draft ? "Revisar ficha" : "Importar ficha"}</b>
        <button disabled={!!busy} onClick={() => show(false)}>
          Fechar
        </button>
      </div>
      {draft ? (
        <>
          <label>
            Nome
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            Descrição
            <textarea
              maxLength={600}
              value={draft.description || ""}
              onChange={(e) =>
                setDraft({ ...draft, description: e.target.value })
              }
            />
          </label>
          <small>
            Confira os grupos, cargas e séries. A indica aquecimento. Toque no
            número para trocar o tipo.
          </small>
          {ignored.length > 0 && (
            <p role="alert">
              Linhas sem exercício reconhecido: {ignored.join(" · ")}
            </p>
          )}
          {["lower", "upper"].map((g) =>
            draft[g].map((ex) => {
              const other = g === "lower" ? "upper" : "lower",
                rest = draft[g].filter((x) => x !== ex);
              return (
                <div key={ex.id}>
                  <button
                    onClick={() =>
                      setDraft({
                        ...draft,
                        [g]: rest,
                        [other]: [...draft[other], ex],
                      })
                    }
                  >
                    {g === "lower" ? "Inferiores" : "Superiores"} · Trocar grupo
                  </button>
                  <SetRow
                    plan
                    exercise={ex}
                    onDelete={() => setDraft({ ...draft, [g]: rest })}
                    onChange={(item) =>
                      setDraft({
                        ...draft,
                        [g]: draft[g].map((x) => (x === ex ? item : x)),
                      })
                    }
                  />
                </div>
              );
            }),
          )}
          <button disabled={!!busy} onClick={() => setDraft(null)}>
            Voltar ao texto
          </button>
          <button
            className="primary"
            disabled={
              !!busy ||
              !draft.name.trim() ||
              !(draft.lower.length + draft.upper.length)
            }
            onClick={save}
          >
            Salvar como nova ficha
          </button>
        </>
      ) : (
        <>
          <small>
            Uma ficha por vez. Foto, PDF, CSV, texto ou arquivo Pumpi do
            personal. A leitura acontece neste dispositivo.
          </small>
          <input
            type="file"
            aria-label="Arquivo da ficha"
            disabled={!!busy}
            accept="image/*,.pdf,.txt,.json,.csv"
            onChange={(e) => {
              load(e.target.files[0]);
              e.target.value = "";
            }}
          />
          <label>
            Nome da ficha
            <input value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label>
            Texto da ficha
            <textarea
              disabled={!!busy}
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              placeholder="Leg press 1x15 aquecimento + 3x12 40 kg"
            />
          </label>
          <small>Exemplo: Leg press 1x15 aquecimento + 3x12 40 kg</small>
          <button
            className="primary"
            disabled={!raw.trim() || !!busy}
            onClick={review}
          >
            Revisar ficha
          </button>
        </>
      )}
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
