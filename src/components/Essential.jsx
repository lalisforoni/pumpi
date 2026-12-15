import { useState } from "react";
import {
  Dumbbell,
  Users,
  FileText,
  ChartNoAxesColumn,
  UserRound,
  Calendar,
  ChevronRight,
  Play,
  BicepsFlexed,
  Footprints,
  Check,
} from "lucide-react";
import { sortSessions } from "../lib/sessionHistory";
import { calcDuration, formatDateBR } from "../lib/utils";
import "./essential.css";

const tabs = [
  ["home", "Treinos", Dumbbell],
  ["friends", "Amigos", Users],
  ["plans", "Fichas", FileText],
  ["metrics", "Métricas", ChartNoAxesColumn],
  ["profile", "Perfil", UserRound],
];

export function Header({ tab, manual, sync }) {
  return (
    <header className="essential-header">
      <strong className="wordmark">
        <svg width="23" height="24" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="var(--accent)"
            d="M2 22V10A9 9 0 0 1 11 1h3a9 9 0 1 1 0 18H9v-6h5a3 3 0 0 0 0-6h-3a3 3 0 0 0-3 3v12z"
          />
          <path fill="#e79c69" d="M2 22l6-6v6zM9 13h6l-6 6z" />
        </svg>
        pumpi
      </strong>
      <div className="spread">
        <h1>{tabs.find(([id]) => id === tab)?.[1]}</h1>
        {tab === "home" && (
          <button aria-label="Registrar treino manual" onClick={manual}>
            <Calendar />
          </button>
        )}
      </div>
      {sync && (
        <small role="status" style={{ color: sync.color }}>
          {sync.label}
        </small>
      )}
    </header>
  );
}

export function Navigation({ tab, select }) {
  return (
    <nav className="tabbar" aria-label="Principal">
      {tabs.map(([id, label, Icon]) => (
        <button
          key={id}
          aria-current={tab === id ? "page" : undefined}
          onClick={() => {
            select(id);
            window.scrollTo(0, 0);
          }}
        >
          <Icon size={22} />
          {label}
        </button>
      ))}
    </nav>
  );
}

export function ExerciseIcon({ item }) {
  const group = item.description || item.name || "";
  const Icon = /inferior|inferiores|lower/i.test(group)
    ? Footprints
    : /superior|superiores|upper/i.test(group)
      ? BicepsFlexed
      : Dumbbell;
  return (
    <span className="exercise-icon">
      <Icon size={25} />
    </span>
  );
}

export function countLabel(item) {
  const n = (item.lower?.length || 0) + (item.upper?.length || 0);
  return n === 1 ? "1 exercício" : n + " exercícios";
}

export function Home({ sessions, plans = [], start, free, open }) {
  const [choice, choose] = useState();
  const [filter, setFilter] = useState(null);
  const today = new Date();
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today);
    date.setDate(today.getDate() - ((today.getDay() + 6) % 7) + i);
    return date;
  });
  const plan =
    choice === null ? null : plans.find((p) => p.id === choice) || plans[0];
  const history = sortSessions(sessions).filter(
    (s) => !filter || new Date(s.date).toDateString() === filter,
  );
  return (
    <>
      <div className="week">
        {week.map((date, i) => {
          const day = date.toDateString();
          return (
            <button
              key={day}
              aria-label={formatDateBR(date)}
              aria-pressed={filter === day}
              onClick={() => setFilter(filter === day ? null : day)}
            >
              {"STQQSSD"[i]}
              <b
                className={
                  (filter || today.toDateString()) === day ? "today" : ""
                }
              >
                {date.getDate()}
              </b>
            </button>
          );
        })}
      </div>
      <section className="sheet launch">
        <div className="line">
          <ExerciseIcon item={plan || {}} />
          <div className="copy">
            <b>{plan?.name || "Treino livre"}</b>
            <small>
              {plan ? countLabel(plan) : "Adicione exercícios durante o treino"}
            </small>
          </div>
          {plans.length > 0 && (
            <>
              <ChevronRight />
              <select
                aria-label="Escolher treino"
                value={plan?.id ?? ""}
                onChange={(e) =>
                  choose(
                    plans.find((p) => String(p.id) === e.target.value)?.id ??
                      null,
                  )
                }
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
                <option value="">Treino livre</option>
              </select>
            </>
          )}
        </div>
        <button
          className="primary"
          onClick={() => (plan ? start(plan) : free())}
        >
          <Play size={18} />
          Iniciar treino
        </button>
      </section>
      <div className="spread">
        <h2>Histórico</h2>
        {filter && <button onClick={() => setFilter(null)}>Ver todos</button>}
      </div>
      <div className="sheet">
        {!history.length && (
          <p className="line">
            {filter
              ? "Nenhum treino neste dia."
              : "Seus treinos vão aparecer aqui."}
          </p>
        )}
        {history.map((s) => {
          const ex = s.lower?.[0] || s.upper?.[0];
          return (
            <button key={s.id} className="line" onClick={() => open(s.id)}>
              <ExerciseIcon item={s} />
              <span className="copy">
                <b>
                  {s.templateName ||
                    (s.manual ? "Treino manual" : "Treino livre")}
                </b>
                <small>
                  {formatDateBR(s.date)} · {countLabel(s)}
                </small>
                {ex && (
                  <small>
                    {ex.machine}
                    {ex.weight ? " · " + ex.weight + "kg" : ""}
                  </small>
                )}
              </span>
              {s.status === "active" ? (
                <small>Em andamento</small>
              ) : (
                calcDuration(s.startedAt, s.finishedAt) || <Check />
              )}
              <ChevronRight size={17} />
            </button>
          );
        })}
      </div>
    </>
  );
}
