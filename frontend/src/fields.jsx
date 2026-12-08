// Profile form sections, shared by onboarding and the profile editor.
import { useRef, useState } from "react";
import { api, BUDGET, DRINKS, SMOKES, STRICT } from "./api.js";
import { Avatar, Chips, Icon, Seg, Spinner, Stepper } from "./ui.jsx";

const GENDER_LABELS = { woman: "Woman", man: "Man", nonbinary: "Non-binary", undisclosed: "Prefer not to say" };
const DIET_LABELS = { none: "No restrictions", vegetarian: "Vegetarian", vegan: "Vegan", kosher: "Kosher",
  halal: "Halal", "gluten-free": "Gluten-free", other: "Other" };

export function AboutFields({ form, set, config }) {
  return (
    <div className="stack">
      <label className="field"><span>First name</span>
        <input className="input" value={form.first_name || ""} maxLength={30} autoComplete="given-name"
          onChange={(e) => set({ first_name: e.target.value })} placeholder="What your table calls you" />
      </label>
      <label className="field"><span>Age</span>
        <input className="input" type="number" inputMode="numeric" min={18} max={99} value={form.age ?? ""}
          onChange={(e) => set({ age: e.target.value === "" ? null : Number(e.target.value) })} />
      </label>
      <div className="field"><span>Gender</span>
        <div className="chips">
          {config.genders.map((g) => (
            <button type="button" key={g} className={`chip ${form.gender === g ? "on" : ""}`}
              onClick={() => set({ gender: g })}>{GENDER_LABELS[g]}</button>
          ))}
        </div>
        <p className="tiny muted" style={{ marginTop: 8 }}>Only used to balance tables. Never shown to anyone.</p>
      </div>
    </div>
  );
}

export function PlaceFields({ form, set, config, notify }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  function locate() {
    if (!navigator.geolocation) { setMsg("Your browser can't share location. Pick a neighborhood below."); return; }
    setBusy(true);
    setMsg("");
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const r = await api("/location", { method: "POST", body: { lat: coords.latitude, lng: coords.longitude } });
        if (r.in_nyc) { set({ neighborhood: r.neighborhood }); notify?.(`You're near ${r.neighborhood}`); }
        else setMsg("MESA isn't in your city yet. We're New York only for now, but you can pick a neighborhood for your trip.");
      } catch (e) { setMsg(e.message); }
      setBusy(false);
    }, () => { setBusy(false); setMsg("Location is off. No problem, just pick a neighborhood."); },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
  }

  return (
    <div className="stack">
      <button type="button" className="btn soft block" onClick={locate} disabled={busy}>
        {busy ? <Spinner /> : <Icon name="locate" className="ic" />} Use my location
      </button>
      <p className="tiny muted">We only save the neighborhood name, never your exact location.</p>
      {msg && <p className="small" style={{ color: "var(--accent)" }}>{msg}</p>}
      <label className="field"><span>Neighborhood you're staying in</span>
        <select className="input" value={form.neighborhood || ""} onChange={(e) => set({ neighborhood: e.target.value })}>
          <option value="" disabled>Pick a neighborhood</option>
          {["Manhattan", "Brooklyn", "Queens", "Bronx", "Staten Island"].map((b) => (
            <optgroup key={b} label={b}>
              {config.neighborhoods.filter(([, bb]) => bb === b).map(([n]) => <option key={n} value={n}>{n}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
    </div>
  );
}

export function FoodFields({ form, set, config }) {
  return (
    <div className="stack">
      <div className="field"><span>Diet</span>
        <div className="chips">
          {config.diets.map((d) => (
            <button type="button" key={d} className={`chip ${form.diet_type === d ? "on" : ""}`}
              onClick={() => set({ diet_type: d, diet_strict: d === "none" ? 0 : Math.max(form.diet_strict || 0, 1) })}>
              {DIET_LABELS[d]}
            </button>
          ))}
        </div>
      </div>
      {form.diet_type !== "none" && (
        <div className="field"><span>How strictly?</span>
          <Seg options={STRICT} value={form.diet_strict ?? 0} onChange={(v) => set({ diet_strict: v })} />
          <p className="tiny muted" style={{ marginTop: 8 }}>If it's strict, we pick a main course that suits it.</p>
        </div>
      )}
      <div className="field"><span>Budget per stop</span>
        <Seg options={BUDGET} value={(form.budget ?? 2) - 1} onChange={(v) => set({ budget: v + 1 })} />
        <p className="tiny muted" style={{ marginTop: 8 }}>You pay for yourself at each stop. We seat you with similar budgets.</p>
      </div>
    </div>
  );
}

export function HabitsFields({ form, set }) {
  return (
    <div className="stack">
      <div className="field"><span>How often do you drink?</span>
        <div className="chips">
          {DRINKS.map((label, i) => (
            <button type="button" key={label} className={`chip ${form.drinks === i ? "on" : ""}`}
              onClick={() => set({ drinks: i })}>{label}</button>
          ))}
        </div>
      </div>
      <div className="field"><span>Do you smoke?</span>
        <Seg options={SMOKES} value={form.smokes ?? -1} onChange={(v) => set({ smokes: v })} />
      </div>
      <div className="field"><span>Languages you speak</span>
        <Stepper value={form.n_languages || 1} min={1} max={5} label="Including English"
          onChange={(v) => set({ n_languages: v })} />
      </div>
    </div>
  );
}

export function InterestsFields({ form, set, config }) {
  const value = form.interests || [];
  return (
    <div className="stack">
      <Chips options={config.interests} value={value} max={8} onChange={(v) => set({ interests: v })} />
      <p className="tiny muted">{value.length}/8 picked. Your table sees what you have in common.</p>
    </div>
  );
}

function resize(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const size = 360;
      const s = Math.min(img.width, img.height);
      const c = document.createElement("canvas");
      c.width = c.height = size;
      c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      resolve(c.toDataURL("image/jpeg", 0.85));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export function PhotoField({ user, setUser, notify }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);

  async function pick(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const photo = await resize(file);
      const r = await api("/me/photo", { method: "POST", body: { photo } });
      setUser(r.user);
    } catch (err) { notify?.(err.message || "Couldn't use that photo."); }
    setBusy(false);
    e.target.value = "";
  }

  return (
    <div className="center">
      <button type="button" className="photo-drop" onClick={() => input.current.click()} aria-label="Add a photo">
        {busy ? <Spinner /> : user.photo ? <img src={user.photo} alt="" /> : <Icon name="camera" className="ic" />}
      </button>
      <input ref={input} type="file" accept="image/*" hidden onChange={pick} />
      <button type="button" className="link small" style={{ marginTop: 10 }} onClick={() => input.current.click()}>
        {user.photo ? "Change photo" : "Add a photo"}
      </button>
    </div>
  );
}

export function BioFields({ form, set }) {
  return (
    <div className="stack">
      <label className="field"><span>Home city</span>
        <input className="input" maxLength={40} value={form.home_city || ""} placeholder="Where you're visiting from"
          onChange={(e) => set({ home_city: e.target.value })} />
      </label>
      <label className="field"><span>A line about you</span>
        <textarea className="input" maxLength={160} value={form.bio || ""} placeholder="In town for a week and eating my way through it."
          onChange={(e) => set({ bio: e.target.value })} />
        <span className="tiny muted" style={{ fontWeight: 400, marginTop: 6 }}>{(form.bio || "").length}/160</span>
      </label>
    </div>
  );
}

export function TableSees({ user }) {
  // A preview of the card your tablemates get, built from your share settings.
  const share = new Set(user.share);
  const me = { id: user.id, first_name: user.first_name, photo: share.has("photo") ? user.photo : null };
  const bits = [share.has("age") && user.age, share.has("home_city") && user.home_city,
    share.has("languages") && `${user.n_languages} language${user.n_languages > 1 ? "s" : ""}`].filter(Boolean);
  return (
    <div className="preview">
      <div className="eyebrow" style={{ marginBottom: 12 }}><Icon name="eye" className="ic" /> What your table sees</div>
      <div className="row">
        <Avatar person={me} size={52} />
        <div className="grow">
          <h3>{user.first_name}</h3>
          <p className="small muted">{bits.join(" · ") || "Just your first name"}</p>
        </div>
      </div>
      {share.has("bio") && user.bio && <p className="serif italic" style={{ marginTop: 12 }}>“{user.bio}”</p>}
      {share.has("socials") && (user.instagram || user.facebook) && <div style={{ marginTop: 12 }}><Socials person={user} light /></div>}
      {share.has("interests") && user.interests.length > 0 && (
        <div className="chips" style={{ marginTop: 12 }}>
          {user.interests.map((i) => <span key={i} className="pill">{i}</span>)}
        </div>
      )}
    </div>
  );
}

export function SocialFields({ form, set }) {
  return (
    <div className="stack">
      <label className="field"><span><Icon name="insta" className="ic" /> Instagram</span>
        <input className="input" value={form.instagram || ""} placeholder="@username" autoCapitalize="none" autoCorrect="off"
          onChange={(e) => set({ instagram: e.target.value })} />
      </label>
      <label className="field"><span><Icon name="fb" className="ic" /> Facebook</span>
        <input className="input" value={form.facebook || ""} placeholder="username or profile link" autoCapitalize="none" autoCorrect="off"
          onChange={(e) => set({ facebook: e.target.value })} />
      </label>
      <p className="tiny muted">Hidden by default. Tablemates see them only if you switch on “Instagram & Facebook” in Privacy, or when you both choose to stay in touch.</p>
    </div>
  );
}

export function Socials({ person, light = false }) {
  if (!person.instagram && !person.facebook) return null;
  const color = light ? "var(--accent)" : "var(--accent-2)";
  return (
    <div className="socials row wrap" style={{ gap: 14, justifyContent: "center" }}>
      {person.instagram && <a href={`https://instagram.com/${person.instagram}`} target="_blank" rel="noreferrer" style={{ color }}>
        <Icon name="insta" className="ic" />@{person.instagram}</a>}
      {person.facebook && <a href={`https://facebook.com/${person.facebook}`} target="_blank" rel="noreferrer" style={{ color }}>
        <Icon name="fb" className="ic" />{person.facebook}</a>}
    </div>
  );
}

const PLAN_EMOJI = { classic: "🍷", bars: "🍸", foodie: "🥟", sober: "🍵" };

export function AgeRange({ lo, hi, onChange }) {
  const MIN = 18, MAX = 80;
  const pct = (v) => ((v - MIN) / (MAX - MIN)) * 100;
  return (
    <div>
      <div className="row between"><span className="range-label">{lo} – {hi >= MAX ? `${MAX}+` : hi}</span>
        <span className="small muted">years old</span></div>
      <div className="range">
        <div className="track"><div className="fill" style={{ left: `${pct(lo)}%`, width: `${pct(Math.min(hi, MAX)) - pct(lo)}%` }} /></div>
        <input type="range" min={MIN} max={MAX} value={lo} aria-label="Youngest"
          onChange={(e) => onChange(Math.min(Number(e.target.value), hi - 4), hi)} />
        <input type="range" min={MIN} max={MAX} value={Math.min(hi, MAX)} aria-label="Oldest"
          onChange={(e) => { const v = Number(e.target.value); onChange(lo, Math.max(v === MAX ? 99 : v, lo + 4)); }} />
      </div>
    </div>
  );
}

export function NightFields({ form, set, config }) {
  return (
    <div className="stack">
      <div className="field"><span>What would you like to do?</span>
        <div className="plans">
          {config.plans.map((p) => (
            <button type="button" key={p.id} className={`plan ${form.plan === p.id ? "on" : ""}`} onClick={() => set({ plan: p.id })}>
              <span className="emoji">{PLAN_EMOJI[p.id]}</span><b>{p.name}</b><span>{p.blurb}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="field"><span>Who you'd like at your table</span>
        <AgeRange lo={form.age_min ?? 18} hi={form.age_max ?? 99} onChange={(age_min, age_max) => set({ age_min, age_max })} />
        <p className="tiny muted" style={{ marginTop: 6 }}>We only seat you with people in your range, who also have you in theirs.</p>
      </div>
    </div>
  );
}
