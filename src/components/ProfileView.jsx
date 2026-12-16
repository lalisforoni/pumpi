import { DEFAULT_WORKOUT_DAYS } from "../lib/storage";
import {
  Bell,
  CalendarDays,
  Moon,
  Download,
  Headphones,
  LockKeyhole,
  LogOut,
  ChevronRight,
} from "lucide-react";
import { useState } from "react";
import {
  supabase,
  requestPasswordReset,
  recoveryCodesEnabled,
} from "../lib/supabase";
import { getLevel, getNextLevel, getLevelPct } from "../lib/gamification";
import NotificationSettings from "./profile/NotificationSettings";

export default function ProfileView({
  profile,
  sessions,
  theme,
  onLogout,
  onRecover,
  accountLabel,
  onDisconnect,
  notifications,
  onNotifications,
  user,
  appearance,
  onAppearance,
  workoutDays = DEFAULT_WORKOUT_DAYS,
  onWorkoutDays,
}) {
  const T = theme;

  const [feedbackType, setFeedbackType] = useState("suggestion");
  const [feedbackText, setFeedbackText] = useState("");
  const [sendingFeedback, setSendingFeedback] = useState(false);

  const doneSessions = sessions.filter((s) => s.status === "done");
  const totalDone = doneSessions.length;

  const level = getLevel(totalDone);
  const nextLevel = getNextLevel(totalDone);
  const levelPct = getLevelPct(totalDone);
  const totalHours = Math.floor(
    doneSessions
      .filter((s) => s.startedAt && s.finishedAt)
      .reduce((acc, s) => acc + (s.finishedAt - s.startedAt), 0) /
      (1000 * 60 * 60),
  );

  const displayName =
    profile?.username || user?.email?.split("@")[0] || "usuária";

  const downloadCSV = () => {
    const rows = [];

    sessions.forEach((session) => {
      [...(session.lower || []), ...(session.upper || [])].forEach(
        (exercise) => {
          for (const set of exercise.sets?.length ? exercise.sets : [exercise]) rows.push({
            date: session.date?.slice(0, 10),
            status: session.status,
            group: (session.lower || []).includes(exercise) ? "lower" : "upper",
            machine: exercise.machine || "",
            weight: set.weight ?? "",
            series: exercise.sets ? 1 : exercise.series || "",
            reps: set.reps ?? "",
            rp: set.rp ?? "",
            set_type: exercise.sets ? set.warm ? "warmup" : "working" : "",
            done: exercise.sets ? String(!!set.done) : "",
            manual: session.manual ? "yes" : "no",
          });
        },
      );
    });

    const header = [
      "date",
      "status",
      "group",
      "machine",
      "weight",
      "series",
      "reps",
      "rp",
      "manual",
      "set_type",
      "done",
    ];

    const csv = [
      header.join(","),
      ...rows.map((row) =>
        header
          .map((h) => `"${String(row[h] ?? "").replace(/^(?=\s*[=+@-])/, "'").replaceAll('"', '""')}"`)
          .join(","),
      ),
    ].join("\n");

    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = "pumpi_treinos.csv";
    a.click();

    URL.revokeObjectURL(url);
  };

  const changePassword = async () => {
    if (!user?.email) return;
    if (recoveryCodesEnabled) return onRecover(user.email);
    const { error } = await requestPasswordReset(user.email);

    if (error) alert("Erro: " + error.message);
    else alert("Email para mudar senha enviado 🍑");
  };

  const sendFeedback = async () => {
    if (!user) return;
    if (!feedbackText.trim()) {
      alert("Escreva sua mensagem primeiro.");
      return;
    }

    setSendingFeedback(true);

    const { error } = await supabase.from("suggestions").insert({
      user_id: user?.id,
      type: feedbackType,
      message: feedbackText.trim(),
    });

    setSendingFeedback(false);

    if (error) {
      alert("Erro ao enviar: " + error.message);
      return;
    }

    setFeedbackText("");
    setFeedbackType("suggestion");
    alert("Mensagem enviada! 🍑");
  };

  const [panel, setPanel] = useState("");
  const toggle = (key) => setPanel(panel === key ? "" : key);
  return (
    <>
      <section className="line identity">
        <svg width="88" height="88" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="50" fill="#f2dcc2" />
          <path
            d="M51 32C7 12 2 70 48 86Q56 88 73 74C103 40 73 20 51 32"
            fill="#de885f"
          />
          <path
            d="M49 31Q58 3 83 16Q70 34 49 31M49 31Q30 32 26 8Q46 11 49 31"
            fill="#697036"
          />
          <path d="M50 33Q68 55 49 80Q59 55 50 33" fill="#a54530" />
        </svg>
        <div className="copy">
          <h2>{user ? displayName : "Neste dispositivo"}</h2>
          <b style={{ color: T.green }}>{level.label}</b>
          <div
            className="ratio"
            style={{
              "--ratio": levelPct + "%",
              "--olive": T.accent,
              "--accent": T.bgCardBorder,
            }}
          />
          <small>
            {totalDone} treinos · Próximo: {nextLevel.label}
          </small>
          <small>{totalHours} h de treino</small>
        </div>
      </section>
      <section className="sheet">
        <button
          className="line"
          onClick={() => toggle("notifications")}
          aria-expanded={panel === "notifications"}
        >
          <Bell />
          Lembretes <small>{notifications?.hour}</small>
          <ChevronRight />
        </button>
        {panel === "notifications" && (
          <NotificationSettings
            theme={T}
            settings={notifications}
            onChange={onNotifications}
          />
        )}
        <button
          className="line"
          onClick={() => toggle("days")}
          aria-expanded={panel === "days"}
        >
          <CalendarDays />
          Dias de treino
          <ChevronRight />
        </button>
        {panel === "days" && (
          <div className="segments" aria-label="Dias da meta semanal">
            {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((name,i)=>{
              const day = (i+1)%7;
              const selected = workoutDays.includes(day);
              return <button key={day} aria-pressed={selected}
                disabled={selected && workoutDays.length===1}
                onClick={()=>onWorkoutDays(selected ? workoutDays.filter(d=>d!==day) : [...workoutDays,day].sort())}>
                {name}
              </button>;
            })}
          </div>
        )}
        <label className="line">
          <Moon />
          Aparência
          <select
            aria-label="Aparência"
            value={appearance}
            onChange={(e) => onAppearance(e.target.value)}
          >
            <option value="auto">Automática</option>
            <option value="dia">Dia</option>
            <option value="noite">Noite</option>
          </select>
        </label>
        <button className="line" onClick={downloadCSV}>
          <Download />
          Exportar CSV
          <ChevronRight />
        </button>
        <button
          className="line"
          onClick={() => toggle("support")}
          aria-expanded={panel === "support"}
        >
          <Headphones />
          Suporte
          <ChevronRight />
        </button>
        {panel === "support" && (
          <div style={{ padding: 16 }}>
            {!user && <p>Entre na conta para enviar sugestões.</p>}
            <select
              value={feedbackType}
              onChange={(e) => setFeedbackType(e.target.value)}
              style={{
                width: "100%",
                padding: "12px",
                borderRadius: "12px",
                border: `1px solid ${T.inputBorder}`,
                background: T.inputBg,
                color: T.text,
                marginBottom: "10px",
                fontFamily: "'DM Sans',sans-serif",
                outline: "none",
              }}
            >
              <option value="suggestion">Sugestão</option>
              <option value="support">Suporte / problema</option>
            </select>

            <textarea
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              placeholder="Escreva aqui..."
              rows={4}
              style={{
                width: "100%",
                padding: "12px",
                borderRadius: "12px",
                border: `1px solid ${T.inputBorder}`,
                background: T.inputBg,
                color: T.text,
                resize: "none",
                marginBottom: "10px",
                fontFamily: "'DM Sans',sans-serif",
                outline: "none",
              }}
            />

            <button
              onClick={sendFeedback}
              disabled={!user || sendingFeedback}
              style={{
                width: "100%",
                padding: "13px",
                borderRadius: "12px",
                border: "none",
                background: T.accent,
                color: T.accentText,
                fontWeight: 800,
                cursor: "pointer",
                fontFamily: "'DM Sans',sans-serif",
              }}
            >
              {sendingFeedback ? "Enviando..." : "Enviar mensagem"}
            </button>
          </div>
        )}
        <button className="line" onClick={changePassword} disabled={!user}>
          <LockKeyhole />
          Mudar senha
          <ChevronRight />
        </button>
      </section>
      <div className="sheet">
        <button className="line" onClick={onLogout}>
          <LogOut />
          {accountLabel}
        </button>
        {onDisconnect && (
          <button className="line" onClick={onDisconnect}>
            <LogOut />
            Sair
          </button>
        )}
      </div>
    </>
  );
}
