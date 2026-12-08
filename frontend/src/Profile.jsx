import { useEffect, useState } from "react";
import { api, BUDGET, DRINKS, SHARE_LABELS, SMOKES, STRICT } from "./api.js";
import { Avatar, Icon, Logo, Sheet, Switch } from "./ui.jsx";
import { alertsState, askForAlerts } from "./alerts.js";
import { AboutFields, BioFields, FoodFields, HabitsFields, InterestsFields, NightFields, PhotoField, PlaceFields, SocialFields, TableSees } from "./fields.jsx";

const SECTIONS = {
  about: ["About you", AboutFields, ["first_name", "age", "gender"]],
  bio: ["Hello line", BioFields, ["home_city", "bio"]],
  place: ["Location", PlaceFields, ["neighborhood"]],
  food: ["Food & budget", FoodFields, ["diet_type", "diet_strict", "budget"]],
  habits: ["Drinks, smoking & languages", HabitsFields, ["drinks", "smokes", "n_languages"]],
  interests: ["Interests", InterestsFields, ["interests"]],
  socials: ["Instagram & Facebook", SocialFields, ["instagram", "facebook"]],
  night: ["Your kind of night", NightFields, ["plan", "age_min", "age_max"]],
};

export default function Profile({ config, user, setUser, notify }) {
  const [edit, setEdit] = useState(null);
  const [settings, setSettings] = useState(false);

  async function save(body, msg = "Saved") {
    try { const r = await api("/me", { method: "PUT", body }); setUser(r.user); notify(msg); return true; }
    catch (e) { notify(e.message); return false; }
  }

  const share = new Set(user.share);
  const toggleShare = (key) => {
    const next = share.has(key) ? user.share.filter((s) => s !== key) : [...user.share, key];
    save({ share: next }, share.has(key) ? `${SHARE_LABELS[key]} hidden from your table` : `${SHARE_LABELS[key]} shared with your table`);
  };

  return (
    <>
      <div className="topbar">
        <Logo />
        <button className="iconbtn" aria-label="Settings" onClick={() => setSettings(true)}><Icon name="gear" /></button>
      </div>
      <div className="screen stack">
        <div className="profile-head">
          <div style={{ display: "inline-block" }}><Avatar person={user} size={104} /></div>
          <h1>{user.first_name}</h1>
          <p className="muted"><Icon name="pin" className="ic" /> {user.neighborhood} · {user.area}</p>
        </div>

        <TableSees user={user} />

        <span className="eyebrow" style={{ marginTop: 22 }}>Your profile</span>
        <div className="list">
          <Row icon="camera" label="Photo" value={user.photo ? "Added" : "Add one"} onClick={() => setEdit("photo")} />
          <Row icon="user" label="About you" value={`${user.age}`} onClick={() => setEdit("about")} />
          <Row icon="edit" label="Hello line" value={user.bio ? "Written" : "Add one"} onClick={() => setEdit("bio")} />
          <Row icon="sparkle" label="Interests" value={`${user.interests.length} picked`} onClick={() => setEdit("interests")} />
          <Row icon="insta" label="Instagram & Facebook" value={[user.instagram && `@${user.instagram}`, user.facebook].filter(Boolean).join(" · ") || "Add yours"} onClick={() => setEdit("socials")} />
        </div>

        <span className="eyebrow" style={{ marginTop: 22 }}>Preferences</span>
        <div className="list">
          <Row icon="heart" label="Your kind of night" value={`${config.plans.find((x) => x.id === user.plan)?.name} · ages ${user.age_min}–${user.age_max >= 80 ? "80+" : user.age_max}`} onClick={() => setEdit("night")} />
          <Row icon="flame" label="Food & budget" value={`${user.diet_type === "none" ? "Anything" : `${STRICT[user.diet_strict]} ${user.diet_type}`} · ${BUDGET[user.budget - 1]}`} onClick={() => setEdit("food")} />
          <Row icon="globe" label="Drinks, smoking & languages" value={`${DRINKS[user.drinks]} · ${SMOKES[user.smokes] === "No" ? "Non-smoker" : "Smokes"}`} onClick={() => setEdit("habits")} />
          <Row icon="pin" label="Location" value={user.neighborhood} onClick={() => setEdit("place")} />
        </div>

        <span className="eyebrow" style={{ marginTop: 22 }}>Privacy · what your table sees</span>
        <div className="list">
          <div><Icon name="user" className="ic" /><span className="grow">First name</span><span className="small muted">Always</span></div>
          {config.shareable.map((key) => (
            <div key={key}><Icon name={share.has(key) ? "eye" : "lock"} className="ic" />
              <span className="grow">{SHARE_LABELS[key]}</span>
              <Switch on={share.has(key)} label={`Share ${SHARE_LABELS[key]}`} onChange={() => toggleShare(key)} /></div>
          ))}
        </div>
        <p className="tiny muted">Tablemates only see what's switched on, and only after you share a table. Your email and exact location are never shown. Instagram and Facebook also show up when you both choose to stay in touch.</p>
      </div>

      {edit === "photo" && (
        <Sheet onClose={() => setEdit(null)}>
          <div className="stack">
            <h2>Your photo</h2>
            <PhotoField user={user} setUser={(u) => { setUser(u); notify("Photo updated"); }} notify={notify} />
            {user.photo && <button className="btn danger block small" onClick={async () => {
              const r = await api("/me/photo", { method: "POST", body: { photo: "" } }); setUser(r.user); setEdit(null);
            }}>Remove photo</button>}
          </div>
        </Sheet>
      )}
      {edit && SECTIONS[edit] && <EditSheet section={SECTIONS[edit]} user={user} config={config} notify={notify}
        onSave={async (body) => (await save(body)) && setEdit(null)} onClose={() => setEdit(null)} />}
      {settings && <Settings user={user} setUser={setUser} save={save} notify={notify} onClose={() => setSettings(false)} />}
    </>
  );
}

function Row({ icon, label, value, onClick }) {
  return (
    <button onClick={onClick}>
      <Icon name={icon} className="ic" />
      <span className="grow">{label}</span>
      <span className="small muted" style={{ maxWidth: "45%", textAlign: "right", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value}</span>
      <Icon name="chev" className="ic" />
    </button>
  );
}

function EditSheet({ section: [title, Fields, keys], user, config, notify, onSave, onClose }) {
  const [form, setForm] = useState(user);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  return (
    <Sheet onClose={onClose}>
      <div className="stack">
        <h2>{title}</h2>
        <Fields form={form} set={set} config={config} notify={notify} />
        <button className="btn accent block big" onClick={() => onSave(Object.fromEntries(keys.map((k) => [k, form[k]])))}>Save</button>
      </div>
    </Sheet>
  );
}

function Settings({ user, setUser, save, notify, onClose }) {
  const [blocked, setBlocked] = useState([]);
  const [confirm, setConfirm] = useState(false);
  const [geo, setGeo] = useState("unknown");
  const [alerts, setAlerts] = useState(alertsState());

  useEffect(() => {
    api("/blocks").then((r) => setBlocked(r.blocked));
    navigator.permissions?.query({ name: "geolocation" }).then((p) => setGeo(p.state)).catch(() => {});
  }, []);

  const unblock = async (id) => setBlocked((await api(`/block/${id}`, { method: "DELETE" })).blocked);
  const logout = async () => { await api("/logout", { method: "POST" }); setUser(null); };
  const remove = async () => { await api("/me", { method: "DELETE" }); setUser(null); };

  return (
    <Sheet onClose={onClose}>
      <div className="stack">
        <h2>Settings</h2>

        <span className="eyebrow">Safety</span>
        <div className="list">
          <div><Icon name="check" className="ic" /><span className="grow">Email</span><span className="pill good">On file</span></div>
          <div><Icon name="shield" className="ic" /><span className="grow">ID check</span><span className="badge">Coming soon</span></div>
        </div>
        <p className="tiny muted">ID verification isn't active yet. Meet in public, stay with your group, and use Report if anything feels off.</p>

        <span className="eyebrow">Notifications & location</span>
        <div className="list">
          <div><Icon name="bell" className="ic" /><span className="grow">Alerts for your night</span>
            <Switch on={user.notify} label="Notifications" onChange={async (v) => { if (v) setAlerts(await askForAlerts()); save({ notify: v }); }} /></div>
          <div><Icon name="sparkle" className="ic" /><span className="grow">Phone notifications</span>
            {alerts === "default" ? <button className="link small" onClick={async () => setAlerts(await askForAlerts())}>Turn on</button>
              : <span className="small muted">{{ granted: "On", denied: "Off (browser settings)", unsupported: "Not on this browser" }[alerts]}</span>}</div>
          <div><Icon name="locate" className="ic" /><span className="grow">Location access</span>
            <span className="small muted">{{ granted: "Allowed", denied: "Off (browser settings)", prompt: "Ask each time" }[geo] || "Browser decides"}</span></div>
        </div>

        <span className="eyebrow">Blocked people</span>
        {blocked.length === 0 ? <p className="small muted">Nobody blocked.</p> : (
          <div className="list">
            {blocked.map((b) => (
              <div key={b.id}><Icon name="ban" className="ic" /><span className="grow">{b.first_name}</span>
                <button className="link small" onClick={() => unblock(b.id)}>Unblock</button></div>
            ))}
          </div>
        )}

        <span className="eyebrow">Account</span>
        <p className="small muted">{user.email}</p>
        <button className="btn ghost block" onClick={logout}><Icon name="logout" className="ic" /> Log out</button>
        {!confirm ? (
          <button className="btn danger block" onClick={() => setConfirm(true)}><Icon name="trash" className="ic" /> Delete account</button>
        ) : (
          <div className="card flat stack">
            <b>Delete your account for good?</b>
            <p className="small muted">This removes your profile, photo, nights and connections. It can't be undone.</p>
            <div className="row"><button className="btn ghost grow" onClick={() => setConfirm(false)}>Keep it</button>
              <button className="btn accent grow" style={{ background: "var(--danger)" }} onClick={remove}>Delete</button></div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
