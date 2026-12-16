import { useState, useEffect, useRef } from "react";
import { sendFile, downloadFile } from "../lib/share";
import { calcWorkoutVolume } from "../lib/gamification";
import { calcDuration } from "../lib/utils";

export async function readPhoto(file) {
  if (!file || !file.type.startsWith("image/") || file.size > 15000000)
    throw Error("Use uma imagem de até 15 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function cover(ctx, img, w, h) {
  const scale = Math.max(w / img.width, h / img.height);
  ctx.drawImage(
    img,
    (w - img.width * scale) / 2,
    (h - img.height * scale) / 2,
    img.width * scale,
    img.height * scale,
  );
}

function draw(canvas, session, mode, image) {
  const ctx = canvas.getContext("2d"),
    w = 1080,
    h = 1920;
  const exercises = [...(session.lower || []), ...(session.upper || [])].filter(
    (e) => !e.skipped,
  );
  const duration = calcDuration(session.startedAt, session.finishedAt);
  const light = mode === "Creme";
  const ink = light ? "#38281f" : "#fff9ed",
    accent = light ? "#a54530" : "#f3d581";
  ctx.clearRect(0, 0, w, h);
  if (light) {
    ctx.fillStyle = "#f6f0e2";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#efdbb0";
    ctx.beginPath();
    ctx.arc(870, 390, 510, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#e8af8d";
    ctx.lineWidth = 6;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(870, 390, 250 + i * 42, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (mode === "Foto" && image) {
    cover(ctx, image, w, h);
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, "#21140d33");
    gradient.addColorStop(0.95, "#21140df5");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  }
  function text(value, x, y, size, color = ink, max = 910) {
    ctx.fillStyle = color;
    ctx.font = "800 " + size + "px system-ui,sans-serif";
    ctx.fillText(value, x, y, max);
  }
  ctx.save();
  if (!light) {
    ctx.shadowColor = "#21140d88";
    ctx.shadowBlur = 14;
  }
  if (mode === "Transparente") {
    // Keep the upper part clear for the photo or video beneath the PNG.
    ctx.textAlign = "center";
    ctx.shadowColor = "#0009";
    ctx.shadowOffsetY = 3;
    const stats = [
      ["Exercícios", exercises.length],
      ["Volume", calcWorkoutVolume(session).toLocaleString("pt-BR") + " kg"],
      ["Tempo", duration || "—"],
    ];
    stats.forEach(([label, value], index) => {
      const y = 1020 + index * 161;
      text(label, w / 2, y, 37, "#fff");
      text(value, w / 2, y + 81, 78, "#fff", 820);
    });
    text("🍑 pumpi", w / 2, 1555, 62, "#fff");
    ctx.restore();
    return;
  }
  text("🍑 pumpi", 80, 340, 76);
  text(
    new Date(session.date)
      .toLocaleDateString("pt-BR", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
      .toUpperCase(),
    80,
    920,
    38,
    accent,
  );
  text("Pump entregue.", 74, 1065, 121);
  text(duration || "Treino concluído", 74, 1260, 146, accent);
  ctx.fillStyle = ink;
  ctx.fillRect(80, 1350, 900, 3);
  text(exercises.length, 80, 1495, 100);
  text(
    calcWorkoutVolume(session).toLocaleString("pt-BR") + " kg",
    490,
    1495,
    100,
    ink,
    490,
  );
  text("EXERCÍCIOS", 80, 1560, 32);
  text("VOLUME", 490, 1560, 32);
  ctx.restore();
}

export default function Story({ session }) {
  const canvas = useRef();
  const [open, show] = useState(false),
    [mode, select] = useState("Transparente"),
    [photo, setPhoto] = useState(null),
    [file, setFile] = useState(null),
    [error, warn] = useState("");
  useEffect(() => {
    if (!open) return;
    setFile(null);
    if (mode === "Foto" && !photo) return;
    try {
      draw(canvas.current, session, mode, photo);
      const raw = atob(canvas.current.toDataURL("image/png").split(",")[1]);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      setFile(new File([bytes], "pumpi-treino.png", { type: "image/png" }));
      warn("");
    } catch {
      warn("Não foi possível gerar a imagem. Tente outro fundo.");
    }
  }, [open, mode, photo, session]);
  if (!open)
    return (
      <button className="feature-btn" onClick={() => show(true)}>
        Compartilhar
      </button>
    );
  return (
    <section
      className="pump-panel"
      role="dialog"
      aria-label="Compartilhar treino"
    >
      <div className="spread">
        <b>Resumo do treino</b>
        <button
          onClick={() => {
            show(false);
            setPhoto(null);
            select("Transparente");
          }}
        >
          Voltar
        </button>
      </div>
      <div className="segments" style={{ margin: 0 }}>
        {["Transparente", "Creme", "Foto"].map((m) => (
          <button key={m} aria-pressed={m === mode} onClick={() => select(m)}>
            {m}
          </button>
        ))}
      </div>
      {mode === "Foto" && (
        <input
          aria-label="Foto de fundo"
          type="file"
          accept="image/*"
          onChange={async (e) => {
            try {
              setPhoto(await readPhoto(e.target.files[0]));
              warn("");
            } catch {
              setPhoto(null);
              warn("Escolha uma foto válida de até 15 MB.");
            }
          }}
        />
      )}
      <canvas
        width="1080"
        height="1920"
        ref={canvas}
        hidden={mode === "Foto" && !photo}
        style={{
          width: "100%",
          maxWidth: "240px",
          margin: "auto",
          borderRadius: 14,
          background: mode === "Transparente"
            ? "repeating-conic-gradient(#444 0 25%, #555 0 50%) 0 0 / 24px 24px"
            : "#49372e",
        }}
      />
      {mode === "Transparente" && (
        <small>O quadriculado só aparece na prévia. Use a imagem sobre qualquer foto ou vídeo.</small>
      )}
      {error && <small role="alert">{error}</small>}
      <button
        disabled={!file}
        className="primary"
        onClick={() => sendFile(file)}
      >
        {file && navigator.canShare?.({ files: [file] }) ? "Escolher aplicativo" : "Salvar imagem"}
      </button>
      {file && navigator.canShare?.({ files: [file] }) && (
        <button className="feature-btn" onClick={() => downloadFile(file)}>Salvar imagem</button>
      )}
    </section>
  );
}
