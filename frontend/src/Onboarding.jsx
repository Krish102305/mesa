import { useState } from "react";
import { api } from "./api.js";
import { Icon, Logo } from "./ui.jsx";
import { AboutFields, BioFields, FoodFields, HabitsFields, InterestsFields, PhotoField, PlaceFields, SocialFields, TableSees } from "./fields.jsx";

const STEPS = [
  { title: "Let's set your place", sub: "First, the basics.", Fields: AboutFields,
    ok: (f) => f.first_name?.trim() && f.age >= 18 && f.gender, keys: ["first_name", "age", "gender"] },
  { title: "Where are you staying?", sub: "We seat you with travelers nearby, so every stop is a short walk.", Fields: PlaceFields,
    ok: (f) => f.neighborhood, keys: ["neighborhood"] },
  { title: "How do you eat?", sub: "So every stop works for everyone at the table.", Fields: FoodFields,
    ok: () => true, keys: ["diet_type", "diet_strict", "budget"] },
  { title: "A few table manners", sub: "These help us seat you with people you'll click with.", Fields: HabitsFields,
    ok: (f) => f.drinks != null && f.smokes != null, keys: ["drinks", "smokes", "n_languages"] },
  { title: "What lights you up?", sub: "Pick at least three. They're the best conversation starters.", Fields: InterestsFields,
    ok: (f) => (f.interests || []).length >= 3, keys: ["interests"] },
  { title: "Say hello", sub: "Optional, but tables warm up faster with a face and a line.", Fields: null,
    ok: () => true, keys: ["home_city", "bio", "instagram", "facebook"] },
];

export default function Onboarding({ config, user, setUser, notify }) {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ ...user, n_languages: user.n_languages || 1, diet_type: user.diet_type || "none", budget: user.budget || 2 });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const s = STEPS[step];
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  async function next() {
    setBusy(true);
    setError("");
    try {
      const body = Object.fromEntries(s.keys.map((k) => [k, form[k] ?? (k === "n_languages" ? 1 : form[k])]));
      const { user: u } = await api("/me", { method: "PUT", body });
      // What's on screen wins: the server copy can still have blanks for later steps.
      setForm((f) => ({ ...u, ...f }));
      if (step < STEPS.length - 1) { setStep(step + 1); window.scrollTo(0, 0); }
      else if (u.onboarded) { setUser(u); notify("You're all set. Welcome to MESA."); }
      else {
        const gap = STEPS.findIndex((st) => st.keys.some((k) => u[k] == null && !["home_city", "bio", "instagram", "facebook"].includes(k)));
        setError("One answer didn't save. Taking you back to it.");
        if (gap >= 0) setStep(gap);
      }
    } catch (e) { setError(e.message); }
    setBusy(false);
  }

  return (
    <div className="app">
      <div className="screen stack" style={{ paddingBottom: 0 }}>
        <div className="row between">
          {step > 0 ? <button className="iconbtn" aria-label="Back" onClick={() => setStep(step - 1)}><Icon name="back" /></button> : <Logo />}
          <span className="small muted">{step + 1} of {STEPS.length}</span>
        </div>
        <div className="progress"><i style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} /></div>
        <div key={step} style={{ animation: "rise .35s ease both" }} className="stack">
          <div style={{ paddingTop: 10 }}>
            <h1>{s.title}</h1>
            <p className="muted" style={{ marginTop: 8 }}>{s.sub}</p>
          </div>
          {s.Fields ? <s.Fields form={form} set={set} config={config} notify={notify} /> : (
            <div className="stack">
              <PhotoField user={user} setUser={(u) => { setUser({ ...u, onboarded: false }); }} notify={notify} />
              <BioFields form={form} set={set} />
              <SocialFields form={form} set={set} />
              <TableSees user={{ ...form, photo: user.photo }} />
              <p className="tiny muted center">You can choose exactly what your table sees in Profile → Privacy.</p>
            </div>
          )}
        </div>
        <div className="ob-foot stack">
          {error && <p className="error">{error}</p>}
          <button className="btn accent block big" disabled={!s.ok(form) || busy} onClick={next}>
            {step === STEPS.length - 1 ? "Finish" : "Continue"}
          </button>
        </div>
      </div>
    </div>
  );
}
