import { useRef, useState, useEffect } from "react";
import { supabase, loginProviders, startOAuth, requestPasswordReset, createRecoveryClient, recoveryCodesEnabled } from "../lib/supabase";

export default function LoginScreen({ theme, onLogin, oauthFailed, onOffline, onCancel, recovery, onRecoveryDone, signingOut, recoveryEmail }) {
  const T = theme;

  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState(recoveryEmail || "");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(oauthFailed ? "Login não concluído. Tente novamente ou entre com e-mail." : "");
  const [providers, setProviders] = useState([]);
  useEffect(() => {
    if (recovery || recoveryEmail) return;
    const controller = new AbortController();
    function refresh(event) {
      if (event?.persisted) setLoading(false);
      loginProviders(controller.signal).then(setProviders).catch(() => setProviders([]));
    }
    refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("online", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [recovery, recoveryEmail]);

  async function socialLogin(provider) {
    setError("");
    setSuccess("");
    setLoading(true);
    try {
      await startOAuth(provider);
    } catch {
      setLoading(false);
      setError("Conecte-se à internet e tente entrar novamente.");
    }
  }
  const [success, setSuccess] = useState("");
  const [code, setCode] = useState("");
  const [codeStep, setCodeStep] = useState(recoveryEmail ? "request" : null);
  const [resendAt, setResendAt] = useState(0);
  const [canResend, setCanResend] = useState(true);
  const recoveryAuth = useRef(null);

  function startResendCooldown() {
    const until = Date.now() + 60_000;
    setResendAt(until);
    setCanResend(false);
    window.setTimeout(() => setCanResend(true), 60_000);
  }

  function recoveryError(error) {
    if (error?.status === 429) return "Limite de envios atingido. Aguarde antes de pedir outro código.";
    return "Não foi possível enviar o e-mail. Tente novamente em instantes.";
  }

  const verifyCode = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const auth = createRecoveryClient();
      if (!auth) throw new Error();
      const result = await auth.verifyOtp({ email: email.trim().toLowerCase(), token: code, type: "recovery" });
      if (result.error || !result.data.session) throw new Error();
      recoveryAuth.current = auth;
      setCode("");
      setPassword("");
      setCodeStep("password");
    } catch {
      setError("Código inválido ou expirado. Confira o e-mail ou peça outro código.");
    } finally {
      setLoading(false);
    }
  };

  const saveRecoveredPassword = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    const { error } = await recoveryAuth.current.updateUser({ password })
      .catch(() => ({ error: true }));
    if (error) {
      setError("Não foi possível salvar a senha. Use uma senha com pelo menos 6 caracteres e tente novamente.");
    } else {
      recoveryAuth.current = null;
      setPassword("");
      setCodeStep(null);
      setSuccess("Senha alterada. Entre com sua nova senha.");
    }
    setLoading(false);
  };

  const handleSubmit = async () => {
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      if (!supabase) throw new Error("Conexão com a conta indisponível.");
      if (mode === "login") {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });

        if (error) throw error;
        if (data.user) onLogin(data.user);
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: { data: { username: username.trim().toLowerCase() } },
        });

        if (error) throw error;

        if (data.session && data.user) {
          await supabase.from("profiles").upsert(
            {
              id: data.user.id,
              username: username.trim().toLowerCase(),
              email: email.trim().toLowerCase(),
            },
            { onConflict: "id" }
          );

          onLogin(data.user);
        } else {
          setSuccess("Conta criada. Confirme seu email para entrar.");
        }
      }
    } catch (e) {
      setError(e.message || "Erro ao entrar");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      setError("Digite seu email primeiro.");
      return;
    }

    if (loading || (recoveryCodesEnabled && Date.now() < resendAt)) return;
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      if (!supabase) throw new Error("Conexão com a conta indisponível.");
      const { error } = await requestPasswordReset(email.trim().toLowerCase());
      if (error) throw error;
      if (recoveryCodesEnabled) {
        setCode("");
        setPassword("");
        setCodeStep("code");
        startResendCooldown();
      }
      setSuccess("Email de recuperação enviado.");
    } catch (error) {
      if (recoveryCodesEnabled && error?.status === 429) startResendCooldown();
      setError(recoveryCodesEnabled ? recoveryError(error) : error.message);
    } finally {
      setLoading(false);
    }
  };

  const updatePassword = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      await onRecoveryDone();
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  };

  const inputStyle = {
    background: T.inputBg,
    border: `1px solid ${T.inputBorder}`,
    borderRadius: "14px",
    color: T.text,
    fontSize: "15px",
    padding: "14px 16px",
    width: "100%",
    fontFamily: "'DM Sans',sans-serif",
    outline: "none",
    marginBottom: "10px",
  };

  if (codeStep) {
    return (
      <main style={{ background: T.bg, color: T.text, minHeight: "100vh", padding: 24 }}>
        <div style={{ maxWidth: 370, margin: "40px auto", fontFamily: "'DM Sans',sans-serif" }}>
          <h1>Recuperar senha</h1>
          {codeStep === "request" ? (
            <button type="button" disabled={loading || !canResend} onClick={handleForgotPassword}>
              Enviar código para meu e-mail
            </button>
          ) : codeStep === "code" ? (
            <>
              <p>Abra o e-mail de recuperação e digite o código de 6 dígitos aqui.</p>
              <form onSubmit={verifyCode}>
                <label htmlFor="recovery-code">Código de recuperação</label>
                <input id="recovery-code" style={inputStyle} inputMode="numeric" autoComplete="one-time-code"
                  required pattern="[0-9]{6}" value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} />
                <button disabled={loading || code.length !== 6}>Confirmar código</button>
              </form>
              <button type="button" disabled={loading || !canResend} onClick={handleForgotPassword}>
                Reenviar código
              </button>
              {!canResend && <p>Aguarde um minuto antes de tentar reenviar.</p>}
            </>
          ) : (
            <form onSubmit={saveRecoveredPassword}>
              <label htmlFor="recovered-password">Nova senha</label>
              <input id="recovered-password" style={inputStyle} autoComplete="new-password"
                type="password" required minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} />
              <button disabled={loading}>Salvar nova senha</button>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
          <button type="button" disabled={loading} onClick={() => {
            recoveryAuth.current = null;
            if (recoveryEmail && onCancel) onCancel();
            setCodeStep(null);
            setCode("");
            setPassword("");
            setSuccess("");
            setError("");
          }}>Voltar para entrar</button>
        </div>
      </main>
    );
  }

  if (recovery) {
    return (
      <main style={{ background: T.bg, color: T.text, minHeight: "100vh", padding: 24 }}>
        <h1>Recuperar senha</h1>
        {recovery === "ready" ? (
          <form onSubmit={updatePassword}>
            <input style={inputStyle} aria-label="Nova senha" autoComplete="new-password"
              type="password" required minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} />
            <button disabled={loading || signingOut}>Salvar nova senha</button>
          </form>
        ) : <p>Abra o link no navegador em que solicitou a recuperação. Se o link expirar, solicite outro.</p>}
        {error && <p role="alert">{error}</p>}
        <a href={import.meta.env.BASE_URL}>Voltar ao Pumpi</a>
      </main>
    );
  }

  return (
    <div
      style={{
        background: T.bg,
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
      }}
    >
      <div style={{ width: "100%", maxWidth: "370px" }}>
        <div style={{ textAlign: "center", marginBottom: "34px" }}>
          <div
            style={{
              width: "78px",
              height: "78px",
              borderRadius: "26px",
              background: `${T.accent}18`,
              border: `1px solid ${T.accent}25`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 18px",
              fontSize: "40px",
            }}
          >
            🍑
          </div>

          <p
            style={{
              color: T.textMuted,
              fontSize: "11px",
              fontWeight: 800,
              letterSpacing: "3px",
              textTransform: "uppercase",
              fontFamily: "'DM Sans',sans-serif",
              margin: "0 0 10px",
            }}
          >
            PUMPI
          </p>

          <h1
            style={{
              color: T.text,
              fontSize: "30px",
              fontWeight: 800,
              lineHeight: 1.05,
              fontFamily: "'DM Sans',sans-serif",
              margin: 0,
            }}
          >
            Seu treino.
            <br />
            Seu pump.
            <br />
            Seu progresso.
          </h1>

          <p
            style={{
              color: T.textSub,
              fontSize: "13px",
              lineHeight: 1.6,
              fontFamily: "'DM Sans',sans-serif",
              marginTop: "14px",
            }}
          >
            O app de treino que transforma
            <br />
            consistência em resultados.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            background: T.bgCard,
            borderRadius: "14px",
            padding: "4px",
            marginBottom: "18px",
            border: `1px solid ${T.bgCardBorder}`,
          }}
        >
          {["login", "signup"].map((item) => (
            <button
              key={item}
              onClick={() => {
                setMode(item);
                setError("");
                setSuccess("");
              }}
              style={{
                flex: 1,
                padding: "11px",
                background: mode === item ? T.accent : "transparent",
                border: "none",
                borderRadius: "10px",
                color: mode === item ? T.accentText : T.textSub,
                fontWeight: 800,
                fontSize: "12px",
                cursor: "pointer",
                fontFamily: "'DM Sans',sans-serif",
                textTransform: "uppercase",
                letterSpacing: "0.5px",
              }}
            >
              {item === "login" ? "Entrar" : "Cadastrar"}
            </button>
          ))}
        </div>

        {mode === "signup" && (
          <input
            placeholder="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            style={inputStyle}
          />
        )}

        <input
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          style={inputStyle}
        />

        <input
          placeholder="Senha"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          type="password"
          style={{ ...inputStyle, marginBottom: "14px" }}
        />

        {error && (
          <p
            style={{
              color: T.danger,
              fontSize: "12px",
              fontFamily: "'DM Sans',sans-serif",
              marginBottom: "10px",
              textAlign: "center",
              fontWeight: 700,
            }}
          >
            {error}
          </p>
        )}

        {success && (
          <p
            style={{
              color: T.green,
              fontSize: "12px",
              fontFamily: "'DM Sans',sans-serif",
              marginBottom: "10px",
              textAlign: "center",
              fontWeight: 700,
            }}
          >
            {success}
          </p>
        )}

        <button
          onClick={handleSubmit}
          aria-label={mode === "login" ? "Entrar na conta" : "Criar conta"}
          disabled={loading || signingOut}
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
            opacity: loading ? 0.7 : 1,
            textTransform: "uppercase",
            letterSpacing: "0.6px",
          }}
        >
          {loading
            ? "Carregando..."
            : mode === "login"
            ? "Entrar"
            : "Criar conta"}
        </button>

        {mode === "login" && (
          <button
            onClick={handleForgotPassword}
            disabled={loading || signingOut}
            style={{
              background: "none",
              border: "none",
              color: T.textMuted,
              fontSize: "12px",
              cursor: "pointer",
              width: "100%",
              marginTop: "14px",
              fontFamily: "'DM Sans',sans-serif",
              textDecoration: "underline",
            }}
          >
            Esqueci minha senha
          </button>
        )}
        {providers.length > 0 && (
          <div style={{ marginTop: 18, textAlign: "center" }}>
            {providers.map(provider => (
              <button key={provider} type="button" disabled={loading || signingOut}
                onClick={() => socialLogin(provider)}
                style={{ ...inputStyle, fontWeight: 600, cursor: "pointer",
                  background: provider === "apple" ? "#000" : "#fff",
                  color: provider === "apple" ? "#fff" : "#202124" }}>
                Continuar com {provider === "apple" ? "Apple" : "Google"}
              </button>
            ))}
            <small style={{ color: T.textMuted }}>
              Já tem conta? Use o mesmo e-mail. Ocultar o e-mail na Apple pode criar uma conta separada.
            </small>
          </div>
        )}
        <button onClick={onOffline} disabled={loading} style={{ ...inputStyle, marginTop: 14 }}>
          Usar sem conta
        </button>
        {onCancel && <button onClick={onCancel} style={inputStyle}>Voltar aos treinos</button>}
      </div>
    </div>
  );
}
