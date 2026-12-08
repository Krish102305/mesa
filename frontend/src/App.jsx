import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";
import { Icon, Spinner, Toast } from "./ui.jsx";
import Welcome from "./Welcome.jsx";
import Onboarding from "./Onboarding.jsx";
import Tonight from "./Tonight.jsx";
import Nights from "./Nights.jsx";
import Profile from "./Profile.jsx";
import MapScreen from "./MapScreen.jsx";
import Splash from "./Splash.jsx";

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
  // The intro plays once per visit (each time the app is opened in a new tab).
  const [intro, setIntro] = useState(() => {
    try { return !sessionStorage.getItem("mesa-intro"); } catch { return true; }
  });
  const endIntro = useCallback(() => {
    setIntro(false);
    try { sessionStorage.setItem("mesa-intro", "1"); } catch { /* private mode */ }
  }, []);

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

  const splash = intro && <Splash onDone={endIntro} />;
  if (user === undefined || !config) return <>{splash}<div className="loading"><Spinner /></div></>;

  const ctx = { config, user, setUser, notify, setTab };
  if (!user) return <><Welcome {...ctx} /><Toast text={toast} />{splash}</>;
  if (!user.onboarded) return <><Onboarding {...ctx} /><Toast text={toast} />{splash}</>;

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
      {splash}
    </div>
  );
}
