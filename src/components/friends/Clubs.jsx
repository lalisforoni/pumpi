import { useEffect, useState, useRef } from "react";
import { Heart, Medal, Users } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { cover, readPhoto } from "../Story";

function Post({ item, owner, busy, request }) {
  const mine = item.comments?.find((c) => c.mine)?.note || "";
  const [comment, edit] = useState(false);
  return (
    <article className="pump-panel">
      <b>{item.nickname}</b>
      <small>{item.day.split("-").reverse().join("/")}</small>
      {item.photo && <img src={item.photo} alt="Foto do check-in" />}
      <div className="pump-actions">
        <button
          aria-label="Curtir"
          aria-pressed={item.liked}
          disabled={busy}
          onClick={() => request("like", { post: item.id })}
        >
          <Heart size={15} fill={item.liked ? "currentColor" : "none"} />{" "}
          {item.likes}
        </button>
        <button onClick={() => edit(!comment)}>
          {mine ? "Editar comentário" : "Comentar"}
        </button>
        {(owner || item.mine) && (
          <button
            disabled={busy}
            onClick={() => {
              if (confirm("Apagar este check-in e seus comentários?"))
                request("remove", { post: item.id });
            }}
          >
            Apagar
          </button>
        )}
      </div>
      {item.comments?.map((c) => (
        <p key={c.nickname}>
          <strong>{c.nickname}</strong> {c.note}
        </p>
      ))}
      {comment && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await request("comment", {
                post: item.id,
                note: e.currentTarget.elements.note.value,
              })
            )
              edit(false);
          }}
        >
          <input
            name="note"
            aria-label="Comentário"
            defaultValue={mine}
            maxLength={240}
          />
          <button disabled={busy}>Salvar comentário</button>
          {mine && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (await request("comment", { post: item.id, note: "" }))
                  edit(false);
              }}
            >
              Remover comentário
            </button>
          )}
        </form>
      )}
    </article>
  );
}

function ClubHome({ club, request, busy, back }) {
  const [period, change] = useState("week"),
    [photo, setPhoto] = useState(null),
    [loading, wait] = useState(false),
    [message, warn] = useState("");
  const mine = club.members.find((m) => m.mine);
  const total = club.members.reduce((n, m) => n + m.total * club.points, 0);
  const sorted = [...club.members].sort((a, b) => b[period] - a[period]);
  async function attach(file) {
    wait(true);
    setPhoto(null);
    warn("");
    try {
      const image = await readPhoto(file);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 400;
      cover(canvas.getContext("2d"), image, 400, 400);
      const jpg = canvas.toDataURL("image/jpeg", 0.64);
      if (jpg.length > 130000) throw Error();
      setPhoto(jpg);
    } catch {
      warn("Tente uma foto menor.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="pump-panel">
        <div className="spread">
          <button disabled={busy} onClick={back}>
            Voltar
          </button>
          <button disabled={busy} onClick={() => request("view")}>
            Atualizar
          </button>
        </div>
        <h2>{club.title}</h2>
        <small>
          Até {club.ends.split("-").reverse().join("/")} · {club.points} pts por
          dia de treino
        </small>
        <strong>
          Meta do grupo · {total} / {club.goal} pts
        </strong>
        <progress value={Math.min(total, club.goal)} max={club.goal} />
        {total >= club.goal && (
          <b>
            <Medal size={18} /> Clube em movimento
          </b>
        )}
        <p>
          Minha meta · {mine.total} / {mine.target} dias
        </p>
        {club.owner && (
          <details>
            <summary>Convidar por código</summary>
            <p>{club.code}</p>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(club.code);
                  warn("Código copiado.");
                } catch {
                  warn("Selecione e copie o código acima.");
                }
              }}
            >
              Copiar código
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (confirm("Invalidar o código anterior?")) request("rotate");
              }}
            >
              Renovar código
            </button>
          </details>
        )}
        {club.today > club.ends ? (
          <b>Desafio encerrado</b>
        ) : mine.checked ? (
          <b>Check-in de hoje registrado</b>
        ) : (
          <>
            <small>
              Um check-in por dia, após sincronizar o treino. Horário de
              Brasília. Seu apelido, a data e a foto escolhida ficam visíveis
              para o clube.
            </small>
            {photo ? (
              <>
                <img src={photo} alt="Prévia do check-in" />
                <button onClick={() => setPhoto(null)}>Retirar foto</button>
              </>
            ) : (
              <label>
                Foto opcional
                <input
                  type="file"
                  accept="image/*"
                  disabled={busy || loading}
                  onChange={(e) => attach(e.target.files[0])}
                />
              </label>
            )}
            <button
              className="primary"
              disabled={busy || loading}
              onClick={async () => {
                if (await request("checkin", { photo })) setPhoto(null);
              }}
            >
              Publicar check-in
            </button>
          </>
        )}
        {message && <small role="status">{message}</small>}
      </div>
      <h2>Ranking</h2>
      <div className="segments">
        {[
          ["week", "Semana"],
          ["month", "Mês"],
          ["total", "Desafio"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-pressed={period === id}
            onClick={() => change(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="sheet">
        {sorted.map((m, i) => (
          <div className="line" key={m.nickname}>
            <b>{1 + sorted.findIndex((x) => x[period] === m[period])}</b>
            <span className="copy">
              {m.nickname}
              {m.mine ? " (eu)" : ""}
              {m.total >= m.target && (
                <small>
                  <Medal size={14} /> Meta alcançada
                </small>
              )}
            </span>
            <b>{m[period] * club.points} pts</b>
          </div>
        ))}
      </div>
      <h2>Últimos check-ins</h2>
      {club.posts.map((item) => (
        <Post
          key={item.id}
          item={item}
          owner={club.owner}
          request={request}
          busy={busy}
        />
      ))}
      <button
        className="feature-btn"
        disabled={busy}
        onClick={() => {
          if (
            confirm(
              club.owner
                ? "Apagar o clube e todos os check-ins?"
                : "Sair e apagar seus check-ins e comentários?",
            )
          )
            request(club.owner ? "close" : "leave");
        }}
      >
        {club.owner ? "Apagar clube" : "Sair do clube"}
      </button>
    </>
  );
}

export default function Clubs() {
  const [list, setList] = useState([]),
    [club, setClub] = useState(null),
    [mode, select] = useState(""),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const sequence = useRef(0);
  async function request(action, fields = {}) {
    const current = ++sequence.current;
    warn("");
    wait(true);
    try {
      const { data, error } = await supabase.rpc("pumpi_club", {
        action,
        args: { club: club?.id, ...fields },
      });
      if (current !== sequence.current) return;
      if (error) throw error;
      if (action === "list") {
        setList(data);
        setClub(null);
      } else if (data) {
        setClub(data);
        select("");
      } else {
        setClub(null);
        return request("list");
      }
      return true;
    } catch (err) {
      if (current === sequence.current)
        warn(
          err.code === "PGRST202"
            ? "Os clubes ainda não estão habilitados neste servidor."
            : err.message === "No workout today"
              ? "Conclua e sincronize um treino de hoje antes de publicar."
              : err.code === "23505"
                ? "Apelido já usado no clube."
                : action === "join"
                  ? "Confira o código e se o desafio ainda está ativo."
                  : "Não foi possível atualizar o clube. Verifique sua conexão e tente novamente.",
        );
    } finally {
      if (current === sequence.current) wait(false);
    }
  }
  useEffect(() => {
    request("list");
    return () => {
      sequence.current++;
    };
  }, []);
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {club ? (
        <ClubHome
          key={club.id}
          club={club}
          busy={busy}
          request={request}
          back={() => {
            setClub(null);
            request("list");
          }}
        />
      ) : (
        <>
          <div className="spread">
            <h2>Clubes</h2>
            <button disabled={busy} onClick={() => request("list")}>
              Atualizar
            </button>
          </div>
          {list.map((item) => (
            <button
              className="line sheet"
              key={item.id}
              disabled={busy}
              onClick={() => request("view", { club: item.id })}
            >
              <Users />
              {item.title}
            </button>
          ))}
          <div className="pump-actions">
            <button className="feature-btn" onClick={() => select("create")}>
              Criar desafio em grupo
            </button>
            <button className="feature-btn" onClick={() => select("join")}>
              Entrar com código
            </button>
          </div>
          {mode && (
            <form
              key={mode}
              className="pump-panel"
              onSubmit={(e) => {
                e.preventDefault();
                const values = Object.fromEntries(
                  new FormData(e.currentTarget),
                );
                if (
                  mode === "create" &&
                  Number(values.target) > Number(values.days)
                ) {
                  warn("A meta pessoal ultrapassa os dias do desafio.");
                  return;
                }
                request(mode, values);
              }}
            >
              {mode === "create" ? (
                <>
                  <label>
                    Nome do clube
                    <input name="title" maxLength={64} required />
                  </label>
                  <label>
                    Duração em dias, a partir de hoje
                    <input
                      name="days"
                      type="number"
                      required
                      min={1}
                      max={366}
                      defaultValue={30}
                    />
                  </label>
                  <label>
                    Pontos por dia treinado
                    <input
                      name="points"
                      type="number"
                      required
                      min={1}
                      max={100}
                      defaultValue={1}
                    />
                  </label>
                  <label>
                    Meta coletiva em pontos
                    <input
                      name="goal"
                      type="number"
                      required
                      min={1}
                      max={100000}
                      defaultValue={30}
                    />
                  </label>
                </>
              ) : (
                <label>
                  Código de convite
                  <input
                    name="code"
                    required
                    autoCapitalize="none"
                    autoCorrect="off"
                  />
                </label>
              )}
              <label>
                Apelido no ranking
                <input name="nickname" required maxLength={32} />
              </label>
              <label>
                Minha meta em dias
                <input
                  name="target"
                  type="number"
                  required
                  min={1}
                  max={366}
                  defaultValue={10}
                />
              </label>
              <small>
                O ranking mostra seu apelido, sua meta e pontos para os membros.
                Publique somente o que deseja compartilhar.
              </small>
              <button className="primary" disabled={busy}>
                {mode === "create" ? "Criar clube" : "Participar"}
              </button>
            </form>
          )}
        </>
      )}
    </>
  );
}
