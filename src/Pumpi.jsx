import { useState, useEffect, useRef } from "react";
import { supabase } from "./lib/supabase";
import { getTimeTheme } from "./lib/themes";
import { sortSessions } from "./lib/sessionHistory";
import { syncWorkouts } from "./lib/sync";
import { calcDuration, formatLongDateBR } from "./lib/utils";

import SessionView from "./components/SessionView";
import FriendsView from "./components/FriendsView";
import MetricsView from "./components/MetricsView";
import ProfileView from "./components/ProfileView";
import ManualSessionModal from "./components/ManualSessionModal";
import CelebrationModal from "./components/CelebrationModal";
import WorkoutPlansView from "./components/WorkoutPlansView";

export default function Pumpi({ store, user, onAccount, accountLabel, onLogout, onRecover }) {
  const [data, setData] = useState({ sessions: [] });
  const [storageError, setStorageError] = useState(false);
  const [profile, setProfile] = useState(null);
  const [activeSession, setActiveSession] = useState(null);
  const [tab, setTab] = useState("home");
  const [loaded, setLoaded] = useState(false);
  const [theme, setTheme] = useState(getTimeTheme());
  const [celebration, setCelebration] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [syncStatus, setSyncStatus] = useState(null);
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState(null);
  

  const alive = useRef(true);
  const syncing = useRef(null);
  const localWrites = useRef(0);
  const syncRequested = useRef(false);
  const connectedUser = useRef(null);
  connectedUser.current = user?.id;
  const touchStartY = useRef(0);
  const T = theme;

  useEffect(() => {
    const id = setInterval(() => setTheme(getTimeTheme()), 60000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    alive.current = true;
    store.read().then((snapshot) => {
      if (alive.current) {
        setData(snapshot);
        setLoaded(true);
        if (snapshot.outbox.length) setSyncStatus("pending");
      }
    }).catch(() => {
      if (alive.current) setStorageError(true);
    });
    return () => { alive.current = false; };
  }, [store]);

  useEffect(() => {
    if (!user?.id || !loaded) {
      setProfile(null);
      setPendingCount(0);
      return;
    }
    loadData();
    const id = setInterval(loadData, 30000);
    window.addEventListener("online", loadData);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", loadData);
    };
  }, [user?.id, loaded]);

  function loadData() {
    const uid = user?.id;
    const available = () => alive.current && connectedUser.current === uid && navigator.onLine;
    if (!uid || !available()) return Promise.resolve();
    if (syncing.current) return syncing.current;

    setSyncStatus("saving");
    const updateStatus = (status) => {
      if (available()) setSyncStatus(status);
    };
    const signal = AbortSignal.timeout(8000);
    Promise.allSettled([
      supabase.from("profiles").select("*").eq("id", uid).maybeSingle().abortSignal(signal)
        .then(({ data }) => { if (available() && data) setProfile(data); }),
      supabase.from("friendships").select("id", { count: "exact", head: true })
        .eq("receiver_id", uid).eq("status", "pending").abortSignal(signal)
        .then(({ count }) => { if (available() && count !== null) setPendingCount(count); }),
    ]);

    syncing.current = syncWorkouts(store, uid, available, (snapshot) => {
      if (available() && localWrites.current === 0) setData(snapshot);
    }).then((ok) => updateStatus(ok === null ? null : ok ? "saved" : "pending"))
      .catch(() => updateStatus("pending"))
      .finally(() => {
        syncing.current = null;
        if (syncRequested.current && available()) {
          syncRequested.current = false;
          loadData();
        }
      });
    return syncing.current;
  }

  const persist = async (optimistic, write) => {
    localWrites.current++;
    setData(optimistic);
    let saved = false;
    try {
      await write();
      saved = true;
    } catch {
      if (alive.current) setStorageError(true);
    } finally {
      localWrites.current--;
    }
    if (!alive.current) return saved;
    if (localWrites.current === 0) {
      store.read().then((snapshot) => {
        if (alive.current && localWrites.current === 0) setData(snapshot);
      }).catch(() => setStorageError(true));
    }
    if (saved) setStorageError(false);
    return saved;
  };

  const commit = async (collection, id, value) => {
    const saved = await persist((state) => {
      const items = state[collection];
      const present = items.some((item) => String(item.id) === String(id));
      let next = items.filter((item) => String(item.id) !== String(id));
      if (value) next = present
        ? items.map((item) => String(item.id) === String(id) ? value : item)
        : [value, ...items];
      return { ...state, [collection]: next };
    }, () => store.commit(collection, id, value));

    if (saved && alive.current) {
      if (user) setSyncStatus("pending");
      if (syncing.current) syncRequested.current = true;
      else loadData();
    }
    return saved;
  };

  const savePreference = (name, value) => persist((state) => ({
    ...state, preferences: { ...state.preferences, [name]: value },
  }), () => store.savePreference(name, value));

  const newSession = async () => {
    const now = Date.now();

    const session = {
      id: now,
      date: new Date(now).toISOString(),
      status: "active",
      startedAt: now,
      finishedAt: null,
      lower: [],
      upper: [],
      fromTemplate: false,
      updatedAt: now,
    };

    if (!await commit("sessions", session.id, session)) return;

    setActiveSession(session.id);
    setTab("session");

  };

  const startSessionFromPlan = async (plan) => {
    const now = Date.now();

    const cloneExercises = (items = []) =>
      items.map((exercise, index) => ({
        ...exercise,
        id: now + index + Math.floor(Math.random() * 1000),
        completed: false,
        weightHistory: exercise.weightHistory || [],
      }));

    const session = {
      id: now,
      date: new Date(now).toISOString(),
      status: "active",
      startedAt: now,
      finishedAt: null,
      lower: cloneExercises(plan.lower || []),
      upper: cloneExercises(plan.upper || []),
      fromTemplate: true,
      templateId: plan.id,
      templateName: plan.name,
      updatedAt: now,
    };

    if (!await commit("sessions", session.id, session)) return;

    setActiveSession(session.id);
    setTab("session");

  };

  const updateSession = async (updated) => {
    const value = { ...updated, updatedAt: Date.now() };
    if (await commit("sessions", updated.id, value)) {
      setActiveSession(updated.id);
      return true;
    }
    return false;
  };

  const finishSession = async () => {
    const session = data.sessions.find((item) => String(item.id) === String(activeSession));
    if (!session) return;
    if (await updateSession({ ...session, status: "done", finishedAt: Date.now() })) {
      setCelebration(true);
    }
  };

  const deleteSession = async (id) => {
    if (!await commit("sessions", id, null)) return;
    setActiveSession(null);
    setTab("home");
    setConfirmDeleteSessionId(null);
  };

  const saveManualSession = async (session) => {
    if (!await commit("sessions", session.id, session)) return;

    setShowManual(false);
    setActiveSession(null);
    setTab("home");

  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      if (alive.current) setRefreshing(false);
    }
  };

  const currentSession = data.sessions.find(
    (s) => String(s.id) === String(activeSession)
  );

  const totalEx = (session) =>
    (session.lower?.length || 0) + (session.upper?.length || 0);

  const statusBadge = (session) => {
    if (session.status === "done") {
      return {
        label: "Pump entregue",
        color: T.green,
        bg: `${T.green}18`,
      };
    }

    if (session.status === "active") {
      return {
        label: "Em andamento",
        color: T.accent,
        bg: `${T.accent}18`,
      };
    }

    return {
      label: "Pronto para treinar",
      color: T.textMuted,
      bg: T.bgCard,
    };
  };

  const getGreeting = () => {
    const hour = new Date().getHours();

    if (hour < 12) return "Bom dia";
    if (hour < 18) return "Boa tarde";
    return "Boa noite";
  };

  const displayName = profile?.username || user?.email?.split("@")[0] || "você";

  const sync =
    syncStatus === "saving"
      ? {
          icon: "🍑",
          label: "Salvando...",
          bg: `${T.accent}18`,
          color: T.accent,
          spin: true,
        }
      : syncStatus === "saved"
      ? {
          icon: "✓",
          label: "Sincronizado",
          bg: `${T.green}18`,
          color: T.green,
          spin: false,
        }
      : syncStatus === "pending"
      ? {
          icon: "!",
          label: "Pendente de sincronização",
          bg: `${T.danger}18`,
          color: T.danger,
          spin: false,
        }
      : null;

  if (!loaded && storageError) return <p role="alert">Falha ao ler seus treinos. Recarregue para tentar novamente.</p>;

  if (!loaded) {
    return (
      <div
        style={{
          background: T.bg,
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "16px",
        }}
      >
        <style>{`
          @keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
          .pumpi-spin{animation:spin 1s linear infinite;display:inline-block;}
        `}</style>

        <span className="pumpi-spin" style={{ fontSize: "48px" }}>
          🍑
        </span>

        <p
          style={{
            color: T.accent,
            fontSize: "13px",
            fontFamily: "'DM Sans',sans-serif",
            fontWeight: 700,
            letterSpacing: "1px",
          }}
        >
          Carregando...
        </p>
      </div>
    );
  }

  return (
    <div
      style={{
        background: T.bg,
        minHeight: "100vh",
        maxWidth: "480px",
        margin: "0 auto",
        fontFamily: "'DM Sans',sans-serif",
        paddingBottom: "80px",
        transition: "background 2s ease",
      }}
    >
      {storageError && <p role="alert" style={{ color: T.text }}>Falha ao salvar no dispositivo. Tente novamente.</p>}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=DM+Mono:wght@400;500&display=swap');
        *{box-sizing:border-box;margin:0;padding:0;}
        html,body{width:100%;height:100%;overflow-x:hidden;}
        input::placeholder{color:${T.textMuted}!important;}
        input[type=number]::-webkit-inner-spin-button{-webkit-appearance:none;}
        input[type=date]{color-scheme:${T.id === "dia" ? "light" : "dark"};}
        select option{background:${T.modalBg};color:${T.text};}
        textarea{font-family:'DM Sans',sans-serif!important;}
        ::-webkit-scrollbar{width:4px;}
        ::-webkit-scrollbar-thumb{background:${T.scrollThumb};border-radius:2px;}
        @keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
        .pumpi-spin{animation:spin 1s linear infinite;display:inline-block;}
      `}</style>

      {celebration && currentSession && (
        <CelebrationModal
          theme={T}
          session={currentSession}
          onClose={() => {
            setCelebration(false);
            setActiveSession(null);
            setTab("home");
          }}
        />
      )}

      {showManual && (
        <ManualSessionModal
          theme={T}
          onSave={saveManualSession}
          onClose={() => setShowManual(false)}
          allSessions={data.sessions}
        />
      )}

      <div
        style={{
          padding: "calc(env(safe-area-inset-top) + 18px) 20px 16px",
          borderBottom: `1px solid ${T.divider}`,
          position: "sticky",
          top: 0,
          background: T.header,
          zIndex: 10,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
          }}
        >
          {tab === "session" ? (
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <button
                onClick={() => setTab("home")}
                style={{
                  background: "none",
                  border: "none",
                  color: T.accent,
                  fontSize: "14px",
                  fontWeight: 700,
                  cursor: "pointer",
                  fontFamily: "'DM Sans',sans-serif",
                }}
              >
                ← Voltar
              </button>

              {currentSession && (
                <button
                  onClick={() => {
                    setConfirmDeleteSessionId(currentSession.id);
                  }}
                  style={{
                    background: "transparent",
                    border: `1px solid ${T.danger}30`,
                    borderRadius: "999px",
                    color: T.danger,
                    fontSize: "11px",
                    fontWeight: 800,
                    padding: "7px 10px",
                    cursor: "pointer",
                    fontFamily: "'DM Sans',sans-serif",
                  }}
                >
                  Excluir
                </button>
              )}
            </div>
          ) : (
            <div style={{ minWidth: 0 }}>
              <p
                style={{
                  color: T.textMuted,
                  fontSize: "10px",
                  fontWeight: 800,
                  letterSpacing: "1.8px",
                  textTransform: "uppercase",
                  fontFamily: "'DM Sans',sans-serif",
                  margin: "0 0 5px",
                }}
              >
                PUMPI
              </p>

              <h1
                style={{
                  color: T.text,
                  fontSize: "21px",
                  fontWeight: 800,
                  lineHeight: 1.1,
                  fontFamily: "'DM Sans',sans-serif",
                  margin: 0,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {getGreeting()}, {displayName} 🍑
              </h1>

              <p
                style={{
                  color: T.textSub,
                  fontSize: "12px",
                  fontFamily: "'DM Sans',sans-serif",
                  marginTop: "5px",
                }}
              >
                Pronta para o treino de hoje?
              </p>

              {sync && (
                <span
                  style={{
                    marginTop: "8px",
                    background: sync.bg,
                    color: sync.color,
                    borderRadius: "999px",
                    padding: "4px 9px",
                    fontSize: "10px",
                    fontWeight: 800,
                    fontFamily: "'DM Sans',sans-serif",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                  }}
                >
                  <span className={sync.spin ? "pumpi-spin" : ""}>
                    {sync.icon}
                  </span>
                  {sync.label}
                </span>
              )}
            </div>
          )}

          {tab === "home" && (
            <div style={{ display: "flex", gap: "8px", flexShrink: 0 }}>
              <button
                onClick={() => setShowManual(true)}
                style={{
                  background: T.bgCard,
                  border: `1px solid ${T.bgCardBorder}`,
                  borderRadius: "14px",
                  color: T.textSub,
                  fontWeight: 800,
                  fontSize: "14px",
                  width: "42px",
                  height: "42px",
                  cursor: "pointer",
                  fontFamily: "'DM Sans',sans-serif",
                }}
              >
                📅
              </button>

              <button
                onClick={newSession}
                style={{
                  background: T.accent,
                  border: "none",
                  borderRadius: "14px",
                  color: T.accentText,
                  fontWeight: 800,
                  fontSize: "12px",
                  padding: "0 16px",
                  height: "42px",
                  cursor: "pointer",
                  fontFamily: "'DM Sans',sans-serif",
                  letterSpacing: "0.4px",
                  textTransform: "uppercase",
                }}
              >
                Iniciar
              </button>
            </div>
          )}

          {tab === "session" && currentSession && (
            <div style={{ textAlign: "right" }}>
              <p
                style={{
                  color: T.textSub,
                  fontSize: "11px",
                  fontFamily: "'DM Sans',sans-serif",
                }}
              >
                {new Date(currentSession.date).toLocaleDateString("pt-BR", {
                  day: "2-digit",
                  month: "short",
                })}
              </p>

              <p
                style={{
                  color: T.textMuted,
                  fontSize: "10px",
                  marginTop: "2px",
                  fontFamily: "'DM Sans',sans-serif",
                }}
              >
                {totalEx(currentSession)} exercícios
              </p>
            </div>
          )}
        </div>
      </div>

      {refreshing && (
        <div
          style={{
            textAlign: "center",
            padding: "12px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
          }}
        >
          <span className="pumpi-spin" style={{ fontSize: "18px" }}>
            🍑
          </span>
          <span
            style={{
              color: T.accent,
              fontSize: "13px",
              fontFamily: "'DM Sans',sans-serif",
              fontWeight: 700,
            }}
          >
            Atualizando...
          </span>
        </div>
      )}

      <div
        style={{ padding: "20px" }}
        onTouchStart={(e) => {
          touchStartY.current = e.touches[0].clientY;
        }}
        onTouchEnd={(e) => {
          const dy = e.changedTouches[0].clientY - touchStartY.current;

          if (dy > 80 && tab !== "session" && !refreshing) {
            touchStartY.current = 0;
            handleRefresh();
          }
        }}
      >
        {tab === "home" &&
          (data.sessions.length === 0 ? (
            <div style={{ textAlign: "center", padding: "70px 20px" }}>
              <div style={{ fontSize: "58px", marginBottom: "18px" }}>🍑</div>

              <h2
                style={{
                  color: T.text,
                  fontSize: "24px",
                  fontWeight: 800,
                  marginBottom: "8px",
                  fontFamily: "'DM Sans',sans-serif",
                  lineHeight: 1.12,
                }}
              >
                Seu treino.
                <br />
                Seu pump.
                <br />
                Seu progresso.
              </h2>

              <p
                style={{
                  color: T.textSub,
                  fontSize: "13px",
                  lineHeight: 1.6,
                  fontFamily: "'DM Sans',sans-serif",
                  marginBottom: "22px",
                }}
              >
                Comece com um treino simples.
                <br />O importante é aparecer.
              </p>

              <button
                onClick={newSession}
                style={{
                  background: T.accent,
                  border: "none",
                  borderRadius: "16px",
                  color: T.accentText,
                  fontWeight: 800,
                  fontSize: "13px",
                  padding: "15px 22px",
                  cursor: "pointer",
                  fontFamily: "'DM Sans',sans-serif",
                  letterSpacing: "0.5px",
                  textTransform: "uppercase",
                }}
              >
                Iniciar treino
              </button>
            </div>
          ) : (
            sortSessions(data.sessions).map((session) => {
              const total = totalEx(session);
              const badge = statusBadge(session);
              const duration = calcDuration(
                session.startedAt,
                session.finishedAt
              );

              return (
                <div
                  key={session.id}
                  onClick={() => {
                    setActiveSession(session.id);
                    setTab("session");
                  }}
                  style={{
                    background: T.bgCard,
                    border: `1px solid ${T.bgCardBorder}`,
                    borderRadius: "18px",
                    padding: "16px",
                    marginBottom: "10px",
                    cursor: "pointer",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      marginBottom: total > 0 ? "10px" : "0",
                      gap: "12px",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <p
                        style={{
                          color: T.text,
                          fontWeight: 800,
                          fontSize: "15px",
                          fontFamily: "'DM Sans',sans-serif",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {formatLongDateBR
                          ? formatLongDateBR(session.date)
                          : new Date(session.date).toLocaleDateString("pt-BR", {
                              weekday: "long",
                              day: "2-digit",
                              month: "long",
                            })}
                      </p>

                      <p
                        style={{
                          color: T.textSub,
                          fontSize: "12px",
                          marginTop: "3px",
                          fontFamily: "'DM Sans',sans-serif",
                        }}
                      >
                        {session.lower?.length || 0} lower ·{" "}
                        {session.upper?.length || 0} upper
                        {duration ? ` · ${duration}` : ""}
                        {session.manual ? " · manual" : ""}
                      </p>
                    </div>

                    <span
                      style={{
                        background: badge.bg,
                        color: badge.color,
                        borderRadius: "999px",
                        padding: "5px 10px",
                        fontSize: "10px",
                        fontWeight: 800,
                        fontFamily: "'DM Sans',sans-serif",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {badge.label}
                    </span>
                  </div>

                  {total > 0 && (
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "5px",
                      }}
                    >
                      {[...(session.lower || []), ...(session.upper || [])]
                        .slice(0, 4)
                        .map((exercise, index) => (
                          <span
                            key={`${exercise.machine}-${index}`}
                            style={{
                              background: `${T.accent}10`,
                              border: `1px solid ${T.accent}18`,
                              borderRadius: "999px",
                              padding: "4px 9px",
                              color: T.textSub,
                              fontSize: "11px",
                              fontFamily: "'DM Sans',sans-serif",
                            }}
                          >
                            {exercise.machine}
                            {exercise.weight ? ` · ${exercise.weight}kg` : ""}
                          </span>
                        ))}

                      {total > 4 && (
                        <span
                          style={{
                            color: T.textMuted,
                            fontSize: "11px",
                            padding: "4px 0",
                            fontFamily: "'DM Sans',sans-serif",
                          }}
                        >
                          +{total - 4} mais
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          ))}

        {tab === "session" && currentSession && (
          <>
            <SessionView
              session={currentSession}
              onUpdate={updateSession}
              onSave={updateSession}
              theme={T}
              onFinish={finishSession}
              data={data.sessions}
            />

            <div style={{ marginTop: "24px", display: "grid", gap: "10px" }}>
              {currentSession.status === "active" && (
                <button
                  onClick={finishSession}
                  style={{
                    background: T.green,
                    border: "none",
                    borderRadius: "16px",
                    color: "#fff",
                    fontWeight: 800,
                    fontSize: "13px",
                    padding: "15px",
                    width: "100%",
                    cursor: "pointer",
                    fontFamily: "'DM Sans',sans-serif",
                    letterSpacing: "0.5px",
                    textTransform: "uppercase",
                  }}
                >
                  Finalizar treino
                </button>
              )}

              {currentSession.status === "done" && (
                <button
                  onClick={() => {
                    setActiveSession(null);
                    setTab("home");
                  }}
                  style={{
                    background: T.accent,
                    border: "none",
                    borderRadius: "16px",
                    color: T.accentText,
                    fontWeight: 800,
                    fontSize: "13px",
                    padding: "15px",
                    width: "100%",
                    cursor: "pointer",
                    fontFamily: "'DM Sans',sans-serif",
                    letterSpacing: "0.5px",
                    textTransform: "uppercase",
                  }}
                >
                  Voltar para meus treinos
                </button>
              )}
            </div>
          </>
        )}

        {tab === "plans" && (
          <div style={{ paddingBottom: "100px" }}>
            <WorkoutPlansView
              theme={T}
              sessions={data.sessions}
              onStartFromPlan={startSessionFromPlan}
              plans={data.plans}
              onCommit={(id, plan) => commit("plans", id, plan)}
            />
          </div>
        )}

        {tab === "metrics" && (
          <div style={{ paddingBottom: "100px" }}>
            <MetricsView sessions={data.sessions} theme={T}
              workoutDays={data.preferences.workoutDays}
              onWorkoutDays={(days) => savePreference("workoutDays", days)}
            />
          </div>
        )}

        {tab === "friends" && (
          <div style={{ paddingBottom: "100px" }}>
            {user ? <FriendsView theme={T} user={user} sessions={data.sessions} store={store} /> :
              <p style={{ color: T.text }}>Entre na sua conta para usar amigos e batalhas.</p>}
          </div>
        )}

        {tab === "profile" && (
          <div style={{ paddingBottom: "100px" }}>
            <ProfileView
              profile={profile}
              sessions={data.sessions}
              theme={T}
              onLogout={onAccount}
              onRecover={onRecover}
              accountLabel={accountLabel}
              onDisconnect={onLogout}
              notifications={data.preferences.notifications}
              onNotifications={(settings) => savePreference("notifications", settings)}
              user={user}
              syncStatus={syncStatus}
            />
          </div>
        )}
      </div>

      {tab !== "session" && (
        <div
          style={{
            position: "fixed",
            bottom: 0,
            left: "50%",
            transform: "translateX(-50%)",
            width: "100%",
            maxWidth: "480px",
            background: T.header,
            borderTop: `1px solid ${T.divider}`,
            display: "flex",
            zIndex: 20,
            paddingBottom: "env(safe-area-inset-bottom)",
          }}
        >
          {[
            { id: "home", label: "Treinos", icon: "🏠" },
            { id: "friends", label: "Amigos", icon: "👯", badge: pendingCount },
            { id: "plans", label: "Fichas", icon: "📋" },
            { id: "metrics", label: "Métricas", icon: "📊" },
            { id: "profile", label: "Perfil", icon: "👤" },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              style={{
                flex: 1,
                padding: "14px 0 18px",
                background: "none",
                border: "none",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <div style={{ position: "relative", display: "inline-block" }}>
                <span style={{ fontSize: "20px" }}>{item.icon}</span>

                {item.badge > 0 && (
                  <span
                    style={{
                      position: "absolute",
                      top: "-4px",
                      right: "-8px",
                      background: T.danger,
                      color: "#fff",
                      fontSize: "9px",
                      fontWeight: 800,
                      padding: "1px 5px",
                      borderRadius: "10px",
                      fontFamily: "'DM Sans',sans-serif",
                    }}
                  >
                    {item.badge}
                  </span>
                )}
              </div>

              <span
                style={{
                  color: tab === item.id ? T.accent : T.textMuted,
                  fontSize: "10px",
                  fontWeight: tab === item.id ? 800 : 500,
                  fontFamily: "'DM Sans',sans-serif",
                  letterSpacing: "0.5px",
                }}
              >
                {item.label}
              </span>

              {tab === item.id && (
                <div
                  style={{
                    width: "20px",
                    height: "2px",
                    background: T.accent,
                    borderRadius: "1px",
                  }}
                />
              )}
            </button>
          ))}
        </div>
            )}

      {confirmDeleteSessionId && (
        <div
          onClick={() => setConfirmDeleteSessionId(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.72)",
            zIndex: 600,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            backdropFilter: "blur(8px)",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: T.modalBg,
              border: `1px solid ${T.bgCardBorder}`,
              borderRadius: "24px 24px 0 0",
              padding: "24px 20px 40px",
              width: "100%",
              maxWidth: "480px",
            }}
          >
            <p
              style={{
                color: T.text,
                fontSize: "18px",
                fontWeight: 800,
                marginBottom: "8px",
                fontFamily: "'DM Sans',sans-serif",
              }}
            >
              Excluir treino?
            </p>

            <p
              style={{
                color: T.textSub,
                fontSize: "13px",
                lineHeight: 1.5,
                marginBottom: "18px",
                fontFamily: "'DM Sans',sans-serif",
              }}
            >
              Essa ação remove o treino do app e do Supabase quando sincronizar.
            </p>

            <button
              type="button"
              onClick={() => {
                const id = confirmDeleteSessionId;
                setConfirmDeleteSessionId(null);
                deleteSession(id);
              }}
              style={{
                width: "100%",
                background: T.danger,
                border: "none",
                borderRadius: "14px",
                color: "#fff",
                fontWeight: 800,
                fontSize: "13px",
                padding: "14px",
                cursor: "pointer",
                fontFamily: "'DM Sans',sans-serif",
                marginBottom: "10px",
              }}
            >
              Excluir treino
            </button>

            <button
              type="button"
              onClick={() => setConfirmDeleteSessionId(null)}
              style={{
                width: "100%",
                background: T.bgCard,
                border: `1px solid ${T.bgCardBorder}`,
                borderRadius: "14px",
                color: T.text,
                fontWeight: 700,
                fontSize: "13px",
                padding: "14px",
                cursor: "pointer",
                fontFamily: "'DM Sans',sans-serif",
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
