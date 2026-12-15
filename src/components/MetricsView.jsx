import { useState } from "react";
import { getPersona } from "../lib/personas";
import {
  calcMachinePRs,
  calcConsistencyStreak,
  calcWeeklyProgress,
  ACHIEVEMENTS,
  getLevel,
  getNextLevel,
  getLevelPct,
} from "../lib/gamification";
import { DEFAULT_WORKOUT_DAYS } from "../lib/storage";

const DAY_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export default function MetricsView({
  sessions,
  theme,
  workoutDays = DEFAULT_WORKOUT_DAYS,
  onWorkoutDays,
}) {
  const T = theme;
  const [showDayPicker, setShowDayPicker] = useState(false);

  const [page, setPage] = useState("Resumo");

  const doneSessions = sessions.filter((s) => s.status === "done");

  const allExercises = sessions.flatMap((s) => [
    ...(s.lower || []).map((e) => ({ ...e, group: "lower", date: s.date })),
    ...(s.upper || []).map((e) => ({ ...e, group: "upper", date: s.date })),
  ]);

  const totalLower = sessions.reduce((a, s) => a + (s.lower?.length || 0), 0);
  const totalUpper = sessions.reduce((a, s) => a + (s.upper?.length || 0), 0);
  const totalDone = doneSessions.length;

  const durations = doneSessions
    .filter((s) => s.startedAt && s.finishedAt)
    .map((s) => Math.floor((s.finishedAt - s.startedAt) / 60000));

  const totalMinutes = durations.reduce((a, b) => a + b, 0);
  const totalHours = Math.floor(totalMinutes / 60);
  const avgDur = durations.length
    ? Math.round(totalMinutes / durations.length)
    : 0;

  const volume = (ex) =>
    (parseFloat(ex.weight) || 0) * (parseFloat(ex.series) || 1);
  const totalKgLifted = allExercises.reduce((acc, ex) => acc + volume(ex), 0);
  let sum = 0;
  const trend = [...sessions]
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    .map((session) => {
      sum += [...(session.lower || []), ...(session.upper || [])].reduce(
        (acc, ex) => acc + volume(ex),
        0,
      );
      return { date: session.date, sum };
    })
    .slice(-8);
  const streak = calcConsistencyStreak(doneSessions, workoutDays);
  const weekly = calcWeeklyProgress(doneSessions, workoutDays);

  const sessionDays = [
    ...new Set(doneSessions.map((s) => s.date.slice(0, 10))),
  ].sort();

  let bestStreak = 0;
  let cur = 0;

  for (let i = 0; i < sessionDays.length; i++) {
    if (i === 0) {
      cur = 1;
    } else {
      const diff =
        (new Date(sessionDays[i]) - new Date(sessionDays[i - 1])) /
        (1000 * 60 * 60 * 24);

      cur = diff === 1 ? cur + 1 : 1;
    }

    if (cur > bestStreak) bestStreak = cur;
  }

  const lowerPct =
    totalLower + totalUpper > 0
      ? Math.round((totalLower / (totalLower + totalUpper)) * 100)
      : 50;

  const upperPct = 100 - lowerPct;

  const machinePRs = calcMachinePRs(allExercises);

  const machineCount = {};
  allExercises.forEach((exercise) => {
    machineCount[exercise.machine] = (machineCount[exercise.machine] || 0) + 1;
  });

  const topMachines = Object.entries(machineCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const level = getLevel(totalDone);
  const nextLevel = getNextLevel(totalDone);
  const levelPct = getLevelPct(totalDone);

  const earnedAchievements = ACHIEVEMENTS.filter((a) =>
    a.check(sessions, streak),
  );

  const pendingAchievements = ACHIEVEMENTS.filter(
    (a) => !a.check(sessions, streak),
  );

  const toggleDay = (dow) => {
    const next = workoutDays.includes(dow)
      ? workoutDays.filter((d) => d !== dow)
      : [...workoutDays, dow].sort();

    onWorkoutDays(next);
  };

  const Bar = ({ pct, color, h = 8 }) => (
    <div
      style={{
        background: T.bgCard,
        borderRadius: "99px",
        height: `${h}px`,
        overflow: "hidden",
        border: `1px solid ${T.bgCardBorder}`,
      }}
    >
      <div
        style={{
          height: "100%",
          width: `${Math.min(100, pct)}%`,
          background: color,
          borderRadius: "99px",
          transition: "width .6s ease",
        }}
      />
    </div>
  );

  const Card = ({ children, style = {} }) => (
    <div
      style={{
        background: T.bgCard,
        border: `1px solid ${T.bgCardBorder}`,
        borderRadius: "16px",
        padding: "16px",
        marginBottom: "12px",
        ...style,
      }}
    >
      {children}
    </div>
  );

  const SectionLabel = ({ children }) => (
    <p
      style={{
        color: T.textMuted,
        fontSize: "10px",
        fontWeight: 700,
        letterSpacing: "2px",
        textTransform: "uppercase",
        fontFamily: "'DM Sans',sans-serif",
        margin: "0 0 8px",
      }}
    >
      {children}
    </p>
  );

  const pct = weekly.pct;
  return (
    <div>
      <div className="segments">
        {["Resumo", "Recordes", "Conquistas"].map((name) => (
          <button
            key={name}
            aria-pressed={page === name}
            onClick={() => setPage(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {page === "Resumo" && (
        <>
          <div className="stats">
            <div>
              <b>{totalDone}</b>treinos
            </div>
            <div>
              <b>{totalHours} h</b>tempo total
            </div>
            <div>
              <b>{avgDur} min</b>média por treino
            </div>
          </div>
          <section className="sheet line spread">
            <div>
              <b>Meta semanal</b>
              <small>
                {weekly.done} de {weekly.target} treinos
              </small>
            </div>
            <b className="ring" style={{ "--progress": pct + "%" }}>
              {pct}%
            </b>
          </section>
          <section className="sheet volume">
            Volume total<h2>{totalKgLifted.toLocaleString("pt-BR")} kg</h2>
            {trend.length > 1 && totalKgLifted > 0 && (
              <>
                <svg
                  viewBox="0 0 300 76"
                  role="img"
                  aria-label="Volume acumulado por treino"
                >
                  {[10, 35, 60].map((y) => (
                    <path key={y} stroke="var(--rule)" d={`M0 ${y}h300`} />
                  ))}
                  {trend.map(({ sum, date }, i) => {
                    const x = 5 + (290 * i) / (trend.length - 1);
                    const y = 70 - (63 * sum) / totalKgLifted;
                    return (
                      <g key={i} fill="var(--accent)">
                        {i > 0 && (
                          <line
                            x1={5 + (290 * (i - 1)) / (trend.length - 1)}
                            y1={70 - (63 * trend[i - 1].sum) / totalKgLifted}
                            x2={x}
                            y2={y}
                            stroke="currentColor"
                            strokeWidth="2"
                          />
                        )}
                        <circle cx={x} cy={y} r="3">
                          <title>
                            {new Date(date).toLocaleDateString("pt-BR")} · {sum}{" "}
                            kg
                          </title>
                        </circle>
                      </g>
                    );
                  })}
                </svg>
                <div className="spread">
                  {[trend[0], trend.at(-1)].map(({ date }, i) => (
                    <small key={i}>
                      {new Date(date).toLocaleDateString("pt-BR")}
                    </small>
                  ))}
                </div>
              </>
            )}
          </section>
          {totalLower + totalUpper > 0 && (
            <section className="sheet volume">
              <div className="spread">
                <small>Inferiores {lowerPct}%</small>
                <small>Superiores {upperPct}%</small>
              </div>
              <div className="ratio" style={{ "--ratio": lowerPct + "%" }} />
            </section>
          )}
          <Card>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "12px",
              }}
            >
              <SectionLabel>Consistência</SectionLabel>

              <button
                onClick={() => setShowDayPicker(!showDayPicker)}
                style={{
                  background: T.bgCard,
                  border: `1px solid ${T.bgCardBorder}`,
                  borderRadius: "8px",
                  color: T.textSub,
                  fontSize: "11px",
                  padding: "4px 10px",
                  cursor: "pointer",
                  fontFamily: "'DM Sans',sans-serif",
                }}
              >
                {showDayPicker ? "Fechar" : "Configurar dias"}
              </button>
            </div>

            {showDayPicker && (
              <div style={{ marginBottom: "14px" }}>
                <p
                  style={{
                    color: T.textMuted,
                    fontSize: "11px",
                    marginBottom: "8px",
                    fontFamily: "'DM Sans',sans-serif",
                  }}
                >
                  Quais são seus dias de treino?
                </p>

                <div style={{ display: "flex", gap: "6px" }}>
                  {DAY_LABELS.map((label, dow) => (
                    <button
                      key={dow}
                      onClick={() => toggleDay(dow)}
                      style={{
                        flex: 1,
                        padding: "8px 0",
                        borderRadius: "8px",
                        border: `1px solid ${
                          workoutDays.includes(dow) ? T.accent : T.bgCardBorder
                        }`,
                        background: workoutDays.includes(dow)
                          ? T.accent
                          : "transparent",
                        color: workoutDays.includes(dow)
                          ? T.accentText
                          : T.textMuted,
                        fontSize: "10px",
                        fontWeight: 700,
                        cursor: "pointer",
                        fontFamily: "'DM Sans',sans-serif",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: "8px",
                marginBottom: "10px",
              }}
            >
              <p
                style={{
                  color: T.text,
                  fontSize: "28px",
                  fontWeight: 800,
                  margin: 0,
                  fontFamily: "'DM Mono',monospace",
                  letterSpacing: "-1px",
                }}
              >
                {streak}
              </p>

              <p
                style={{
                  color: T.textSub,
                  fontSize: "13px",
                  margin: 0,
                  fontFamily: "'DM Sans',sans-serif",
                }}
              >
                dias seguidos
              </p>

              <p
                style={{
                  color: T.textMuted,
                  fontSize: "11px",
                  margin: "0 0 0 auto",
                  fontFamily: "'DM Sans',sans-serif",
                }}
              >
                melhor: {bestStreak}
              </p>
            </div>

            <Bar
              pct={Math.min(100, (streak / 30) * 100)}
              color={T.accent}
              h={6}
            />
          </Card>
        </>
      )}
      {page === "Recordes" && (
        <>
          {!allExercises.length && (
            <p>Registre exercícios para ver seus recordes.</p>
          )}

          {Object.keys(machinePRs).length > 0 && (
            <Card>
              <SectionLabel>Meus PRs</SectionLabel>

              <div
                style={{ display: "flex", flexDirection: "column", gap: "6px" }}
              >
                {Object.entries(machinePRs)
                  .sort((a, b) => b[1] - a[1])
                  .map(([name, kg]) => {
                    const persona = getPersona(name);

                    return (
                      <div
                        key={name}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "8px 12px",
                          background: `${persona.color}10`,
                          border: `1px solid ${persona.color}25`,
                          borderRadius: "10px",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                          }}
                        >
                          <span style={{ fontSize: "14px" }}>
                            {persona.emoji}
                          </span>
                          <span
                            style={{
                              color: T.text,
                              fontSize: "12px",
                              fontFamily: "'DM Sans',sans-serif",
                            }}
                          >
                            {name}
                          </span>
                        </div>

                        <span
                          style={{
                            color: T.text,
                            fontSize: "14px",
                            fontWeight: 700,
                            fontFamily: "'DM Mono',monospace",
                          }}
                        >
                          {kg}kg
                        </span>
                      </div>
                    );
                  })}
              </div>
            </Card>
          )}
          {topMachines.length > 0 && (
            <Card>
              <SectionLabel>Suas Favoritas</SectionLabel>

              {topMachines.map(([name, count], i) => {
                const persona = getPersona(name);
                const pct = Math.round((count / topMachines[0][1]) * 100);

                return (
                  <div key={name} style={{ marginBottom: "10px" }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: "4px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                        }}
                      >
                        <span style={{ fontSize: "14px" }}>
                          {persona.emoji}
                        </span>
                        <span
                          style={{
                            color: T.text,
                            fontSize: "12px",
                            fontWeight: 500,
                            fontFamily: "'DM Sans',sans-serif",
                          }}
                        >
                          {persona.name}
                        </span>

                        {i === 0 && (
                          <span
                            style={{
                              background: `${T.accent}20`,
                              color: T.accent,
                              fontSize: "9px",
                              padding: "1px 6px",
                              borderRadius: "10px",
                              fontFamily: "'DM Sans',sans-serif",
                            }}
                          >
                            favorita
                          </span>
                        )}
                      </div>

                      <span
                        style={{
                          color: T.textSub,
                          fontSize: "11px",
                          fontFamily: "'DM Mono',monospace",
                        }}
                      >
                        {count}x
                      </span>
                    </div>

                    <Bar pct={pct} color={persona.color} h={5} />
                  </div>
                );
              })}
            </Card>
          )}
        </>
      )}
      {page === "Conquistas" && (
        <>
          <Card>
            <SectionLabel>Nível</SectionLabel>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-end",
                marginBottom: "10px",
              }}
            >
              <div>
                <p
                  style={{
                    color: T.text,
                    fontSize: "22px",
                    fontWeight: 800,
                    margin: 0,
                    fontFamily: "'DM Sans',sans-serif",
                  }}
                >
                  {level.label}
                </p>
                <p
                  style={{
                    color: T.textMuted,
                    fontSize: "11px",
                    margin: "3px 0 0",
                    fontFamily: "'DM Sans',sans-serif",
                  }}
                >
                  {level.desc}
                </p>
              </div>

              <span style={{ color: T.accent, fontSize: "22px" }}>✦</span>
            </div>

            <Bar pct={levelPct} color={T.accent} h={8} />

            <p
              style={{
                color: T.textMuted,
                fontSize: "11px",
                margin: "8px 0 0",
                fontFamily: "'DM Sans',sans-serif",
              }}
            >
              Próximo nível: {nextLevel.label}
            </p>
          </Card>
          {(earnedAchievements.length > 0 ||
            pendingAchievements.length > 0) && (
            <Card>
              <SectionLabel>Conquistas</SectionLabel>

              {earnedAchievements.map((achievement) => (
                <div
                  key={achievement.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    padding: "10px 0",
                    borderBottom: `1px solid ${T.divider}`,
                  }}
                >
                  <div
                    style={{
                      width: "36px",
                      height: "36px",
                      background: `${T.accent}15`,
                      borderRadius: "10px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "16px",
                      flexShrink: 0,
                      color: T.accent,
                      fontWeight: 800,
                    }}
                  >
                    ✓
                  </div>

                  <div style={{ flex: 1 }}>
                    <p
                      style={{
                        color: T.text,
                        fontSize: "13px",
                        fontWeight: 700,
                        margin: 0,
                        fontFamily: "'DM Sans',sans-serif",
                      }}
                    >
                      {achievement.name}
                    </p>
                    <p
                      style={{
                        color: T.textMuted,
                        fontSize: "11px",
                        margin: "2px 0 0",
                        fontFamily: "'DM Sans',sans-serif",
                      }}
                    >
                      {achievement.desc}
                    </p>
                  </div>

                  <span
                    style={{
                      background: `${T.green}15`,
                      color: T.green,
                      fontSize: "10px",
                      fontWeight: 700,
                      padding: "3px 8px",
                      borderRadius: "20px",
                      fontFamily: "'DM Sans',sans-serif",
                      flexShrink: 0,
                    }}
                  >
                    conquistado
                  </span>
                </div>
              ))}

              {pendingAchievements.slice(0, 3).map((achievement) => (
                <div
                  key={achievement.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    padding: "10px 0",
                    borderBottom: `1px solid ${T.divider}`,
                    opacity: 0.5,
                  }}
                >
                  <div
                    style={{
                      width: "36px",
                      height: "36px",
                      background: T.bgCard,
                      border: `1px solid ${T.bgCardBorder}`,
                      borderRadius: "10px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "16px",
                      flexShrink: 0,
                    }}
                  >
                    ○
                  </div>

                  <div style={{ flex: 1 }}>
                    <p
                      style={{
                        color: T.text,
                        fontSize: "13px",
                        fontWeight: 700,
                        margin: 0,
                        fontFamily: "'DM Sans',sans-serif",
                      }}
                    >
                      {achievement.name}
                    </p>
                    <p
                      style={{
                        color: T.textMuted,
                        fontSize: "11px",
                        margin: "2px 0 0",
                        fontFamily: "'DM Sans',sans-serif",
                      }}
                    >
                      {achievement.desc}
                    </p>
                  </div>
                </div>
              ))}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
