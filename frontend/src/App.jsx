import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";
import { Icon, Spinner, Toast } from "./ui.jsx";
import Welcome from "./Welcome.jsx";
import Onboarding from "./Onboarding.jsx";
import Tonight from "./Tonight.jsx";
import Nights from "./Nights.jsx";
import Profile from "./Profile.jsx";
import MapScreen from "./MapScreen.jsx";

const TABS = [
  ["tonight", "Tonight", "flame"],
  ["map", "Map", "map"],
  ["nights", "My nights", "calendar"],
  ["profile", "Profile", "user"],
];

export default function App() {
  const [config, setConfig] = useState(null);
  const [user, setUser] = useState(undefined); // undefined = still loading
  const [tab, setTab] = useState("tonight");
  const [toast, setToast] = useState("");

  const notify = useCallback((text) => {
    setToast(text);
    clearTimeout(notify.t);
    notify.t = setTimeout(() => setToast(""), 3200);
  }, []);

  useEffect(() => {
    Promise.all([api("/config"), api("/me")]).then(([c, m]) => { setConfig(c); setUser(m.user); })
      .catch(() => setUser(null));
  }, []);

  useEffect(() => { window.scrollTo(0, 0); }, [tab]);

  if (user === undefined || !config) return <div className="loading"><Spinner /></div>;

  const ctx = { config, user, setUser, notify, setTab };
  if (!user) return <><Welcome {...ctx} /><Toast text={toast} /></>;
  if (!user.onboarded) return <><Onboarding {...ctx} /><Toast text={toast} /></>;

  return (
    <div className="app">
      {tab === "tonight" && <Tonight {...ctx} />}
      {tab === "map" && <MapScreen {...ctx} />}
      {tab === "nights" && <Nights {...ctx} />}
      {tab === "profile" && <Profile {...ctx} />}
      <nav className={`nav ${tab === "tonight" ? "dark" : ""}`} aria-label="Main">
        {TABS.map(([id, label, icon]) => (
          <button key={id} className={tab === id ? "on" : ""} onClick={() => setTab(id)} aria-label={label}>
            <Icon name={icon} /><span>{label}</span>
          </button>
        ))}
      </nav>
      <Toast text={toast} />
    </div>
  );
}
