import { useState } from "react";
import { api } from "./api.js";
import { Logo, Sheet } from "./ui.jsx";

const SEATS = [
  ["A", 0, 18], ["M", 72, 340], ["J", 144, 200], ["S", 216, 28], ["L", 288, 150],
];

export default function Welcome({ setUser }) {
  const [mode, setMode] = useState(null); // "signup" | "login"

  return (
    <div className="welcome">
      <Logo />
      <div className="hero-table" aria-hidden="true">
        <div className="halo" />
        <div className="plate" />
        <div className="flame" />
        {SEATS.map(([letter, deg, hue], i) => {
          const a = ((deg - 90) * Math.PI) / 180;
          return (
            <div key={i} className="seat" style={{
              left: 125 + Math.cos(a) * 108, top: 125 + Math.sin(a) * 108, animationDelay: `${0.15 * i}s`,
              background: `linear-gradient(140deg, hsl(${hue} 62% 58%), hsl(${hue + 20} 55% 36%))`,
            }}>{letter}</div>
          );
        })}
      </div>
      <h1>Three stops.<br />Five strangers.<br /><em className="italic">One night</em> in New York.</h1>
      <p className="lede">Traveling alone? Join by 6 AM, meet your table in the group chat, then share a progressive dinner. Each stop is revealed when you get there.</p>
      <div className="courses">
        <div><b>6:30</b><span>Drinks & small plates</span></div>
        <div><b>7:30</b><span>Main course</span></div>
        <div><b>8:45</b><span>Dessert or nightcap</span></div>
      </div>
      <div style={{ marginTop: 26 }} className="stack">
        <button className="btn glow block big" onClick={() => setMode("signup")}>Get started</button>
        <button className="btn ghost block" style={{ color: "var(--night-ink)", boxShadow: "inset 0 0 0 1.5px rgba(255,236,214,.18)" }}
          onClick={() => setMode("login")}>I already have an account</button>
      </div>
      {mode && <AuthSheet mode={mode} setMode={setMode} setUser={setUser} />}
    </div>
  );
}

function AuthSheet({ mode, setMode, setUser }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { user } = await api(signup ? "/signup" : "/login", { method: "POST", body: { email, password } });
      setUser(user);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Sheet onClose={() => setMode(null)}>
      <form className="stack" onSubmit={submit}>
        <h2>{signup ? "Create your account" : "Welcome back"}</h2>
        <p className="muted">{signup ? "It takes about two minutes to set your place at the table." : "Log in to see tonight's table."}</p>
        <label className="field"><span>Email</span>
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field"><span>Password</span>
          <input className="input" type="password" autoComplete={signup ? "new-password" : "current-password"} required
            minLength={signup ? 8 : undefined} value={password} onChange={(e) => setPassword(e.target.value)}
            placeholder={signup ? "At least 8 characters" : ""} />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn accent block big" disabled={busy}>{signup ? "Create account" : "Log in"}</button>
        <p className="center small muted">
          {signup ? "Already have an account? " : "New to MESA? "}
          <button type="button" className="link" onClick={() => { setMode(signup ? "login" : "signup"); setError(""); }}>
            {signup ? "Log in" : "Create one"}
          </button>
        </p>
      </form>
    </Sheet>
  );
}
