import { useEffect, useState } from "react";
import { Pause, Play, RotateCcw, Timer } from "lucide-react";

const twoDigits = (n) => String(n).padStart(2, "0");

function TimePart({ label, limit, value, onChange }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {Array.from({ length: limit }, (_, n) => (
        <option key={n} value={n}>{twoDigits(n)}</option>
      ))}
    </select>
  );
}

export default function RestTimer() {
  const [minutes, setMinutes] = useState(1);
  const [seconds, setSeconds] = useState(0);
  const [deadline, setDeadline] = useState(null);
  const [remaining, setRemaining] = useState(null);
  const duration = (minutes * 60 + seconds) * 1000;
  const running = deadline !== null;
  const finished = remaining === 0;
  const displayed = Math.ceil(remaining / 1000);

  useEffect(() => {
    if (deadline === null) return;
    let timeout;
    // Recalculate from the end time when a background tab becomes visible.
    function tick() {
      clearTimeout(timeout);
      const left = Math.max(0, deadline - Date.now());
      setRemaining(left);
      if (!left) setDeadline(null);
      else timeout = setTimeout(tick, left % 1000 || 1000);
    }
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [deadline]);

  function toggle() {
    if (running) {
      setRemaining(Math.max(0, deadline - Date.now()));
      setDeadline(null);
    } else {
      const left = remaining || duration;
      setRemaining(left);
      setDeadline(Date.now() + left);
    }
  }

  return (
    <section className="rest" aria-label="Cronômetro de descanso">
      <div className="rest-title" role="status">
        <Timer size={16} />
        {finished ? "Fim da pausa" : remaining !== null && !running ? "Pausado" : "Descanso"}
      </div>
      {remaining === null ? (
        <div className="rest-inputs">
          <TimePart label="Minutos" limit={100} value={minutes} onChange={setMinutes} />
          <span>:</span>
          <TimePart label="Segundos" limit={60} value={seconds} onChange={setSeconds} />
        </div>
      ) : (
        <b role="timer">{twoDigits(Math.floor(displayed / 60))}:{twoDigits(displayed % 60)}</b>
      )}
      <button className="rest-play" onClick={toggle} disabled={!duration}
        aria-label={running ? "Pausar descanso" : remaining ? "Continuar descanso" : "Iniciar descanso"}>
        {running ? <Pause size={19} /> : <Play size={19} />}
      </button>
      <button aria-label="Redefinir descanso" disabled={remaining === null}
        onClick={() => { setDeadline(null); setRemaining(null); }}>
        <RotateCcw size={19} />
      </button>
    </section>
  );
}
