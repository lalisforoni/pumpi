import Clubs from "./friends/Clubs";
import { UserPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  acceptFriendRequest,
  createBattleRequest,
  loadFriendsData,
  loadBattleScoreboard,
  searchProfileByEmail,
  sendFriendRequest,
} from "../lib/friendsApi";

import FriendsList from "./friends/FriendsList";
import AddFriend from "./friends/AddFriend";
import BattlesView from "./friends/BattlesView";
import BattleModal from "./friends/BattleModal";

export default function FriendsView({ theme, user, sessions, store }) {
  const T = theme;

  const [tab, setTab] = useState("friends");

  const [friends, setFriends] = useState([]);
  const [pending, setPending] = useState([]);
  const [sent, setSent] = useState([]);
  const [battles, setBattles] = useState([]);
  const [suggestions, setSuggestions] = useState([]);

  const [loading, setLoading] = useState(false);

  const [selectedFriend, setSelectedFriend] = useState(null);
  const [selectedBattle, setSelectedBattle] = useState(null);
  const [battleDetail, setBattleDetail] = useState(null);
  const [loadingBattle, setLoadingBattle] = useState(false);
  const scoreRequest = useRef(0);

  useEffect(() => {
    let alive = true;

    if (user?.id) {
      refreshFriends(alive);
    }

    return () => {
      alive = false;
    };
  }, [user?.id]);

  useEffect(() => {
    const handleFocus = () => {
      if (user?.id) {
        refreshFriends();
      }
    };

    window.addEventListener("focus", handleFocus);

    return () => {
      window.removeEventListener("focus", handleFocus);
    };
  }, [user?.id]);

  const refreshFriends = async (alive = true) => {
    if (!user?.id) return;

    setLoading(true);

    try {
      const result = await loadFriendsData(user.id);

      if (!alive) return;

      const cachedResult = {
        ...result,
        userId: user.id,
      };

      setFriends(result.friends || []);
      setPending(result.pending || []);
      setSent(result.sent || []);
      setBattles(result.battles || []);
      setSuggestions(result.suggestions || []);

      await store.saveFriends(cachedResult).catch(() => {});
    } catch (error) {
      console.error("refreshFriends falhou:", error.message);

      const cached = await store
        .read()
        .then((snapshot) => snapshot.friends)
        .catch(() => null);

      if (cached && (!cached.userId || cached.userId === user?.id)) {
        setFriends(cached.friends || []);
        setPending(cached.pending || []);
        setSent(cached.sent || []);
        setBattles(cached.battles || []);
        setSuggestions(cached.suggestions || []);
      }
    } finally {
      if (alive) setLoading(false);
    }
  };

  const handleSearch = async (email) => {
    try {
      return await searchProfileByEmail(email, user?.id);
    } catch {
      return null;
    }
  };

  const handleSendRequest = async (receiverId) => {
    try {
      const { error } = await sendFriendRequest(user?.id, receiverId);
      if (error) throw error;

      await refreshFriends();
    } catch (error) {
      alert("Erro ao enviar pedido: " + error.message);
    }
  };

  const handleAccept = async (friendshipId) => {
    try {
      const { error } = await acceptFriendRequest(friendshipId);
      if (error) throw error;

      await refreshFriends();
    } catch (error) {
      alert("Erro ao aceitar: " + error.message);
    }
  };

  const handleCreateBattle = async (opponentId, type) => {
    try {
      const { error } = await createBattleRequest(user?.id, opponentId, type);
      if (error) throw error;

      setSelectedFriend(null);
      setTab("battles");

      await refreshFriends();
    } catch (error) {
      alert("Erro ao criar comparação: " + error.message);
    }
  };

  const openBattle = async (battle, friend, shareScore) => {
    const request = ++scoreRequest.current;
    setSelectedBattle(battle);
    setBattleDetail(null);
    setLoadingBattle(true);

    try {
      const scoreboard = await loadBattleScoreboard(battle.id, shareScore);
      if (request === scoreRequest.current)
        setBattleDetail({ friend, ...scoreboard });
    } catch {
      if (request === scoreRequest.current) {
        setBattleDetail({
          error: "Não foi possível carregar o placar. Tente novamente.",
        });
      }
    } finally {
      if (request === scoreRequest.current) setLoadingBattle(false);
    }
  };

  const battleTypes = [
    {
      id: "streak",
      label: "Sequência de treinos",
      desc: "Compara a melhor sequência dentro de 7 dias.",
    },
    {
      id: "lower",
      label: "Lower Body",
      desc: "Compara quem registra mais exercícios lower.",
    },
    {
      id: "total",
      label: "Treinos concluídos",
      desc: "Compara quem finaliza mais treinos.",
    },
  ];

  const Card = ({ children }) => (
    <div
      style={{
        background: T.bgCard,
        border: `1px solid ${T.bgCardBorder}`,
        borderRadius: "16px",
        padding: "14px",
        marginBottom: "10px",
      }}
    >
      {children}
    </div>
  );

  const hasAnyFriendData =
    friends.length > 0 ||
    pending.length > 0 ||
    sent.length > 0 ||
    battles.length > 0;

  return (
    <div>
      <button
        className="addFriend"
        aria-label="Adicionar amigo"
        onClick={() => setTab("add")}
      >
        <UserPlus />
      </button>
      <div className="segments">
        {[
          ["friends", "Amigos"],
          ["battles", "Progresso"],
          ["list", "Batalhas"],
          ["clubs", "Clubes"],
        ].map(([id, name]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {name}
            {id === "friends" && pending.length > 0
              ? " (" + pending.length + ")"
              : ""}
          </button>
        ))}
      </div>
      {tab==="clubs" && <Clubs/>}
      {loading && !hasAnyFriendData && (
        <Card>
          <p
            style={{
              color: T.textSub,
              fontSize: "13px",
              fontFamily: "'DM Sans',sans-serif",
              margin: 0,
            }}
          >
            Carregando amigos...
          </p>
        </Card>
      )}

      {tab === "friends" && (
        <FriendsList
          theme={T}
          friends={friends}
          pending={pending}
          sent={sent}
          onAccept={handleAccept}
          onCompare={setSelectedFriend}
        />
      )}

      {tab === "add" && (
        <AddFriend
          theme={T}
          suggestions={suggestions}
          onSearch={handleSearch}
          onSendRequest={handleSendRequest}
        />
      )}

      {(tab === "battles" ||
        tab === "list" ||
        (tab === "friends" && battles.length > 0)) && (
        <BattlesView
          theme={T}
          showStats={tab === "battles"}
          battles={tab === "friends" ? battles.slice(0, 1) : battles}
          friends={friends}
          sessions={sessions}
          user={user}
          onOpenBattle={openBattle}
        />
      )}

      {selectedFriend && (
        <div
          onClick={() => setSelectedFriend(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.72)",
            zIndex: 200,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            backdropFilter: "blur(8px)",
          }}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{
              background: T.modalBg,
              border: `1px solid ${T.bgCardBorder}`,
              borderRadius: "24px 24px 0 0",
              padding: "24px 20px 40px",
              width: "100%",
              maxWidth: "480px",
            }}
          >
            <div
              style={{
                width: "36px",
                height: "4px",
                background: `${T.accent}40`,
                borderRadius: "2px",
                margin: "0 auto 20px",
              }}
            />

            <p
              style={{
                color: T.text,
                fontSize: "18px",
                fontWeight: 800,
                fontFamily: "'DM Sans',sans-serif",
                marginBottom: "6px",
              }}
            >
              Comparar com @{selectedFriend.username}
            </p>

            <p
              style={{
                color: T.textMuted,
                fontSize: "12px",
                fontFamily: "'DM Sans',sans-serif",
                marginBottom: "16px",
                lineHeight: 1.5,
              }}
            >
              Escolha uma métrica para acompanhar por 7 dias.
            </p>

            {battleTypes.map((battleType) => (
              <button
                key={battleType.id}
                onClick={() =>
                  handleCreateBattle(selectedFriend.id, battleType.id)
                }
                style={{
                  width: "100%",
                  background: T.bgCard,
                  border: `1px solid ${T.bgCardBorder}`,
                  borderRadius: "14px",
                  padding: "14px",
                  marginBottom: "8px",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <p
                  style={{
                    color: T.text,
                    fontSize: "13px",
                    fontWeight: 800,
                    margin: "0 0 2px",
                    fontFamily: "'DM Sans',sans-serif",
                  }}
                >
                  {battleType.label}
                </p>

                <p
                  style={{
                    color: T.textMuted,
                    fontSize: "11px",
                    margin: 0,
                    fontFamily: "'DM Sans',sans-serif",
                    lineHeight: 1.4,
                  }}
                >
                  {battleType.desc}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {selectedBattle && (
        <BattleModal
          theme={T}
          battle={selectedBattle}
          detail={battleDetail}
          loading={loadingBattle}
          onShare={(share) =>
            openBattle(selectedBattle, battleDetail.friend, share)
          }
          onClose={() => {
            scoreRequest.current++;
            setSelectedBattle(null);
            setBattleDetail(null);
          }}
        />
      )}
    </div>
  );
}
