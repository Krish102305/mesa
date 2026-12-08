import { useEffect, useState } from "react";

// "Mesa" is Spanish for "table". The intro spins through the word in other languages.
const WORDS = [
  ["Table", "English"], ["Tisch", "German"], ["Tavolo", "Italian"], ["テーブル", "Japanese"],
  ["Стол", "Russian"], ["桌子", "Mandarin"], ["Masa", "Turkish"], ["طاولة", "Arabic"],
  ["Τραπέζι", "Greek"], ["मेज़", "Hindi"], ["식탁", "Korean"], ["Tafel", "Dutch"],
  ["שולחן", "Hebrew"], ["Bàn", "Vietnamese"], ["Stół", "Polish"], ["Meza", "Swahili"],
  ["โต๊ะ", "Thai"], ["Bord", "Swedish"], ["Meja", "Indonesian"], ["Table", "French"],
];

const SEATS = [0, 72, 144, 216, 288];

function schedule() {
  // [word, language, how long it stays] — starts slow, speeds up, slows into the landing
  const steps = [["MESA", "", 750]];
  WORDS.forEach(([w, lang], i) => {
    const t = i / (WORDS.length - 1);
    steps.push([w, lang, Math.round(210 - 135 * Math.sin(Math.PI * t * 0.85))]);
  });
  steps.push(["MESA", "Spanish · table", 1150]);
  return steps;
}

export default function Splash({ onDone }) {
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const [steps] = useState(() => (reduced ? [["MESA", "", 900]] : schedule()));
  const [i, setI] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const last = i === steps.length - 1;

  useEffect(() => {
    if (leaving) return undefined;
    const t = setTimeout(() => (last ? setLeaving(true) : setI(i + 1)), steps[i][2]);
    return () => clearTimeout(t);
  }, [i, last, leaving, steps]);

  useEffect(() => {
    if (!leaving) return undefined;
    const t = setTimeout(onDone, reduced ? 300 : 750);
    return () => clearTimeout(t);
  }, [leaving, onDone, reduced]);

  const [word, lang] = steps[i];
  const landed = last && !reduced;
  const progress = i / (steps.length - 1);

  return (
    <div className={`splash ${leaving ? "out" : ""} ${reduced ? "calm" : ""}`} onClick={() => setLeaving(true)}
      role="img" aria-label="MESA">
      <div className="splash-glow" style={{ opacity: 0.35 + progress * 0.65 }} />
      <div className={`splash-ring ${landed ? "lit" : ""}`} aria-hidden="true">
        {SEATS.map((deg, k) => {
          const a = ((deg - 90) * Math.PI) / 180;
          return <i key={deg} style={{ left: `${50 + Math.cos(a) * 50}%`, top: `${50 + Math.sin(a) * 50}%`, transitionDelay: `${k * 70}ms` }} />;
        })}
      </div>
      <div className="splash-stage">
        <div key={i} className={`splash-word ${word === "MESA" ? "brand" : ""} ${landed ? "landed" : ""}`}
          style={landed ? undefined : { animationDuration: `${Math.min(240, Math.round(steps[i][2] * 0.6))}ms` }}>{word}</div>
        <div key={`l${i}`} className="splash-lang">{lang}</div>
      </div>
      <div className="splash-bar"><i style={{ width: `${progress * 100}%` }} /></div>
      <div className="splash-skip">Tap to skip</div>
    </div>
  );
}
