import Story from "./components/Story";
import { templateExercise } from "./lib/sets";
import { Header, Navigation, Home } from "./components/Essential";
import { day, night } from "./lib/themes";
import { useState, useEffect, useRef } from "react";
import { supabase } from "./lib/supabase";
import { syncWorkouts } from "./lib/sync";

import SessionView from "./components/SessionView";
import FriendsView from "./components/FriendsView";
import MetricsView from "./components/MetricsView";
import ProfileView from "./components/ProfileView";
import ManualSessionModal from "./components/ManualSessionModal";
import CelebrationModal from "./components/CelebrationModal";
import WorkoutPlansView from "./components/WorkoutPlansView";

export default function Pumpi({
  store,
  user,
  onAccount,
  accountLabel,
  onLogout,
  onRecover,
  theme: autoTheme,
}) {
  const [data, setData] = useState({ sessions: [] });

  const appearance = data.preferences?.appearance;
  const T =
    appearance === "dia" ? day : appearance === "noite" ? night : autoTheme;
  useEffect(() => {
    document.body.style.backgroundColor = T.bg;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", T.bg);
  }, [T, autoTheme]);
  const [storageError, setStorageError] = useState(false);
  const [profile, setProfile] = useState(null);
  const [activeSession, setActiveSession] = useState(null);
  const [tab, setTab] = useState("home");
  const [loaded, setLoaded] = useState(false);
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
  useEffect(() => {
    alive.current = true;
    store
      .read()
      .then((snapshot) => {
        if (alive.current) {
          setData(snapshot);
          setLoaded(true);
          if (snapshot.outbox.length) setSyncStatus("pending");
        }
      })
      .catch(() => {
        if (alive.current) setStorageError(true);
      });
    return () => {
      alive.current = false;
    };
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
    const available = () =>
      alive.current && connectedUser.current === uid && navigator.onLine;
    if (!uid || !available()) return Promise.resolve();
    if (syncing.current) return syncing.current;

    setSyncStatus("saving");
    const updateStatus = (status) => {
      if (available()) setSyncStatus(status);
    };
    const signal = AbortSignal.timeout(8000);
    Promise.allSettled([
      supabase
        .from("profiles")
        .select("*")
        .eq("id", uid)
        .maybeSingle()
        .abortSignal(signal)
        .then(({ data }) => {
          if (available() && data) setProfile(data);
        }),
      supabase
        .from("friendships")
        .select("id", { count: "exact", head: true })
        .eq("receiver_id", uid)
        .eq("status", "pending")
        .abortSignal(signal)
        .then(({ count }) => {
          if (available() && count !== null) setPendingCount(count);
        }),
    ]);

    syncing.current = syncWorkouts(store, uid, available, (snapshot) => {
      if (available() && localWrites.current === 0) setData(snapshot);
    })
      .then((ok) => updateStatus(ok === null ? null : ok ? "saved" : "pending"))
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
      store
        .read()
        .then((snapshot) => {
          if (alive.current && localWrites.current === 0) setData(snapshot);
        })
        .catch(() => setStorageError(true));
    }
    if (saved) setStorageError(false);
    return saved;
  };

  const commit = async (collection, id, value) => {
    const saved = await persist(
      (state) => {
        const items = state[collection];
        const present = items.some((item) => String(item.id) === String(id));
        let next = items.filter((item) => String(item.id) !== String(id));
        if (value)
          next = present
            ? items.map((item) =>
                String(item.id) === String(id) ? value : item,
              )
            : [value, ...items];
        return { ...state, [collection]: next };
      },
      () => store.commit(collection, id, value),
    );

    if (saved && alive.current) {
      if (user) setSyncStatus("pending");
      if (syncing.current) syncRequested.current = true;
      else loadData();
    }
    return saved;
  };

  const savePreference = (name, value) =>
    persist(
      (state) => ({
        ...state,
        preferences: { ...state.preferences, [name]: value },
      }),
      () => store.savePreference(name, value),
    );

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

    if (!(await commit("sessions", session.id, session))) return;

    setActiveSession(session.id);
    setTab("session");
  };

  const startSessionFromPlan = async (plan) => {
    const now = Date.now();

    const cloneExercises = (items = []) =>
      items.map(exercise=>({...exercise,...templateExercise(exercise),weightHistory:exercise.weightHistory||[]}));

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

    if (!(await commit("sessions", session.id, session))) return;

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
    const session = data.sessions.find(
      (item) => String(item.id) === String(activeSession),
    );
    if (!session) return;
    if (
      await updateSession({
        ...session,
        status: "done",
        finishedAt: Date.now(),
      })
    ) {
      setCelebration(true);
    }
  };

  const deleteSession = async (id) => {
    if (!(await commit("sessions", id, null))) return;
    setActiveSession(null);
    setTab("home");
    setConfirmDeleteSessionId(null);
  };

  const saveManualSession = async (session) => {
    if (!(await commit("sessions", session.id, session))) return;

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
    (s) => String(s.id) === String(activeSession),
  );

  const totalEx = (session) =>
    (session.lower?.length || 0) + (session.upper?.length || 0);

  const sync = {
    saving: {label: "Salvando...", color: T.accent},
    saved: {label: "Sincronizado", color: T.green},
    pending: {label: "Pendente de sincronização", color: T.danger},
  }[syncStatus];

  if (!loaded && storageError)
    return (
      <p role="alert">
        Falha ao ler seus treinos. Recarregue para tentar novamente.
      </p>
    );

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
      className="essential"
      style={{
        "--accent": T.accent,
        "--contrast": T.accentText,
        "--ink": T.text,
        "--olive": T.green,
        "--card": T.bgCard,
        "--rule": T.bgCardBorder,
        "--muted": T.textSub,
        "--base": T.bg,
        color: T.text,
        background: T.bg,
        minHeight: "100vh",
        maxWidth: "480px",
        margin: "0 auto",
        fontFamily: "'DM Sans',sans-serif",
        paddingBottom: "80px",
        transition: "background 2s ease",
      }}
    >
      {storageError && (
        <p role="alert" style={{ color: T.text }}>
          Falha ao salvar no dispositivo. Tente novamente.
        </p>
      )}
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

      {tab !== "session" ? (
        <Header tab={tab} manual={() => setShowManual(true)} sync={sync} />
      ) : (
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
      )}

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
        style={{ padding: "0 16px 50px" }}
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
        {tab === "home" && (
          <Home
            sessions={data.sessions}
            free={newSession}
            open={(id) => {
              setActiveSession(id);
              setTab("session");
            }}
          />
        )}
        {tab === "session" && currentSession && (
          <>
            <SessionView
              memory={data.preferences.machineMemory}
              onMemory={next=>savePreference("machineMemory",next)}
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
                    color: T.greenText,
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

              {currentSession.status === "done" && !celebration && <Story session={currentSession}/>}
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
            <MetricsView
              sessions={data.sessions}
              theme={T}
              workoutDays={data.preferences.workoutDays}
              onWorkoutDays={(days) => savePreference("workoutDays", days)}
            />
          </div>
        )}

        {tab === "friends" && (
          <div style={{ paddingBottom: "100px" }}>
            {user ? (
              <FriendsView
                theme={T}
                user={user}
                sessions={data.sessions}
                store={store}
              />
            ) : (
              <p style={{ color: T.text }}>
                Entre na sua conta para usar amigos e batalhas.
              </p>
            )}
          </div>
        )}

        {tab === "profile" && (
          <div style={{ paddingBottom: "100px" }}>
            <ProfileView
              appearance={appearance || "auto"}
              onAppearance={(value) => savePreference("appearance", value)}
              profile={profile}
              sessions={data.sessions}
              theme={T}
              onLogout={onAccount}
              onRecover={onRecover}
              accountLabel={accountLabel}
              onDisconnect={onLogout}
              notifications={data.preferences.notifications}
              onNotifications={(settings) =>
                savePreference("notifications", settings)
              }
              user={user}
              workoutDays={data.preferences.workoutDays}
              onWorkoutDays={(days) => savePreference("workoutDays", days)}
            />
          </div>
        )}
      </div>

      {tab !== "session" && <Navigation tab={tab} select={setTab} />}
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
                color: T.dangerText,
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
