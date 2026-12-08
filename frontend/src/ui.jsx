import { useEffect } from "react";
import { createPortal } from "react-dom";

// ---------- icons (stroke icons, 24px grid) ----------
const paths = {
  flame: "M12 3c1 3 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5 .3 1.6 1 2.6 2 3 0-3 .5-5.5.5-8z",
  calendar: "M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM4 10h16M8 3v4M16 3v4",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z",
  pin: "M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  walk: "M13 4.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zM9 21l2.5-7.5L14 16v5M10.5 9l-3 3 2 1M11.5 8.5l2.5 2 3 .5",
  close: "M6 6l12 12M18 6L6 18",
  back: "M15 5l-7 7 7 7",
  chev: "M9 5l7 7-7 7",
  shield: "M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  star: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z",
  camera: "M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  flag: "M5 21V4M5 4h11l-2 4 2 4H5",
  ban: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0",
  logout: "M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10",
  trash: "M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 3 2.5 15 0 18M12 3c-2.5 3-2.5 15 0 18",
  heart: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
  locate: "M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2v3M12 19v3M2 12h3M19 12h3",
  edit: "M4 20h4l10.5-10.5a2.1 2.1 0 0 0-4-4L4 16z",
  eye: "M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  send: "M4 12l16-8-6 16-2.5-6.5z M11.5 13.5L20 4",
  map: "M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5zM9 4v13.5M15 6.5V20",
  chat: "M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 4V16h0A1.5 1.5 0 0 1 4 14.5z",
  insta: "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM17.3 6.7h.01",
  fb: "M14 8h2.5V4.5H14A3.5 3.5 0 0 0 10.5 8v2.5H8V14h2.5v6.5H14V14h2.5l.5-3.5h-3V8.5A.5.5 0 0 1 14 8z",
  thumb: "M7 10v10H4V10zM7 10l4-7c1.5 0 2.5 1 2.2 2.6L12.5 9H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7",
  calAdd: "M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM4 10h16M8 3v4M16 3v4M12 13v5M9.5 15.5h5",
  hourglass: "M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
};

export function Icon({ name, className = "", fill = false }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill={fill ? "currentColor" : "none"} stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

export function Logo() {
  return (
    <div className="logo">
      <svg viewBox="0 0 64 64">
        <circle cx="32" cy="34" r="14" fill="none" stroke="#e8a35a" strokeWidth="4" />
        <circle cx="32" cy="12" r="5" fill="#c9502a" />
        <circle cx="12" cy="42" r="5" fill="#c9502a" />
        <circle cx="52" cy="42" r="5" fill="#c9502a" />
      </svg>
      MESA
    </div>
  );
}

// ---------- avatar: photo, or initial on a warm gradient ----------
const HUES = [[18, 32], [340, 10], [28, 45], [200, 230], [150, 175], [265, 295], [45, 20]];
export function Avatar({ person, size = 48 }) {
  const [a, b] = HUES[(person?.id || 0) % HUES.length];
  const style = {
    width: size, height: size, fontSize: size * 0.42,
    background: `linear-gradient(140deg, hsl(${a} 62% 58%), hsl(${b} 55% 38%))`,
  };
  return (
    <div className="avatar" style={style}>
      {person?.photo ? <img src={person.photo} alt="" /> : (person?.first_name || "?").slice(0, 1).toUpperCase()}
    </div>
  );
}

// ---------- bottom sheet ----------
export function Sheet({ onClose, children, dark = false }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose]);
  // Portal to <body>: a parent's animation transform would otherwise trap the sheet under the nav.
  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <div className={`sheet ${dark ? "dark" : ""}`} role="dialog" aria-modal="true">
        <div className="grab" />
        {children}
      </div>
    </>,
    document.body,
  );
}

export function Toast({ text }) {
  if (!text) return null;
  return createPortal(<div className="toast" role="status"><Icon name="sparkle" className="ic" />{text}</div>, document.body);
}

export function Switch({ on, onChange, label }) {
  return <button type="button" className={`switch ${on ? "on" : ""}`} role="switch" aria-checked={on}
    aria-label={label} onClick={() => onChange(!on)} />;
}

export function Seg({ options, value, onChange }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map((label, i) => (
        <button type="button" key={label} className={value === i ? "on" : ""} role="radio"
          aria-checked={value === i} onClick={() => onChange(i)}>{label}</button>
      ))}
    </div>
  );
}

export function Chips({ options, value, onChange, max = 99, common = [] }) {
  const toggle = (o) => value.includes(o) ? onChange(value.filter((v) => v !== o))
    : value.length < max && onChange([...value, o]);
  return (
    <div className="chips">
      {options.map((o) => (
        <button type="button" key={o} onClick={() => onChange && toggle(o)}
          className={`chip ${value.includes(o) ? "on" : ""} ${common.includes(o) ? "common" : ""}`}>{o}</button>
      ))}
    </div>
  );
}

export function Stepper({ value, min, max, onChange, label }) {
  return (
    <div className="stepper">
      <span className="grow">{label}</span>
      <button type="button" aria-label="Fewer" onClick={() => onChange(Math.max(min, value - 1))}>−</button>
      <span className="n">{value}{value === max ? "+" : ""}</span>
      <button type="button" aria-label="More" onClick={() => onChange(Math.min(max, value + 1))}>+</button>
    </div>
  );
}

export function Spinner() {
  return <div className="spinner" />;
}
