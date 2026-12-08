import { useEffect, useState } from "react";
import { api, day } from "./api.js";
import { Avatar, Icon, Logo, Spinner } from "./ui.jsx";
import { PersonSheet } from "./People.jsx";

export default function Nights({ config, notify, setTab }) {
  const [data, setData] = useState(null);
  const [person, setPerson] = useState(null);

  const load = () => api("/nights").then(setData).catch((e) => notify(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <div className="loading"><Spinner /></div>;
  const tables = data.past.filter((n) => !n.not_seated);
  const friends = tables.flatMap((t) => t.people.filter((p) => p.mutual).map((p) => ({ ...p, night: t.night, tableId: t.id })));
  const nothing = !data.upcoming.length && !data.past.length;

  return (
    <>
      <div className="topbar"><Logo /></div>
      <div className="screen stack">
        <h1>My nights</h1>

        {nothing && (
          <div className="card center stack" style={{ padding: 30 }}>
            <div style={{ fontSize: 40 }}>🍷</div>
            <h3>Your first table is waiting</h3>
            <p className="muted small">Nights you join show up here, with the people you met and the stops you found.</p>
            <button className="btn accent" onClick={() => setTab("tonight")}>See tonight</button>
          </div>
        )}

        {data.upcoming.length > 0 && <span className="eyebrow">Upcoming</span>}
        {data.upcoming.map((n) => (
          <div key={n} className="card row">
            <div className="avatar" style={{ width: 48, height: 48, background: "var(--accent)", borderRadius: 14, fontSize: 16 }}>
              {day(n, { day: "numeric" })}
            </div>
            <div className="grow"><b>{day(n)}</b><p className="small muted">Tables set at 6:30 AM · dinner at 6:30 PM</p></div>
            <span className="pill good"><Icon name="check" />Joined</span>
          </div>
        ))}

        {friends.length > 0 && (
          <>
            <span className="eyebrow">People you connected with</span>
            <div className="list">
              {friends.map((p) => (
                <button key={`${p.tableId}-${p.id}`} onClick={() => setPerson(p)}>
                  <Avatar person={p} size={40} />
                  <div className="grow"><b>{p.first_name}</b><div className="small muted">{[p.instagram && `@${p.instagram}`, p.facebook].filter(Boolean).join(" · ") || "No socials added yet"}</div></div>
                  <span className="tiny muted">{day(p.night, { month: "short", day: "numeric" })}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {data.past.length > 0 && <span className="eyebrow">Past dinners</span>}
        {data.past.map((t) => t.not_seated ? (
          <div key={t.night} className="card flat row">
            <Icon name="calendar" className="ic" />
            <div className="grow"><b>{day(t.night)}</b><p className="small muted">Not enough travelers nearby that night</p></div>
          </div>
        ) : (
          <div key={t.id} className="card night-card">
            <div className="top row between">
              <div>
                <div className="tiny" style={{ color: "var(--night-muted)" }}>{day(t.night)}</div>
                <h3 style={{ marginTop: 2 }}>{t.area}</h3>
              </div>
              <div className="faces">{t.people.slice(0, 5).map((p) => <Avatar key={p.id} person={p} size={34} />)}</div>
            </div>
            <div style={{ padding: "14px 18px" }} className="stack">
              {t.stops.map((s) => (
                <div key={s.n} className="row small">
                  <span className="serif" style={{ width: 18, color: "var(--accent)" }}>{s.n}</span>
                  <span className="grow">{s.unlocked ? <><b>{s.name}</b> <span className="muted">· {s.cuisine}</span></> : <span className="muted">Not revealed</span>}</span>
                </div>
              ))}
              <div className="chips">
                {t.people.map((p) => (
                  <button key={p.id} className="chip" onClick={() => setPerson({ ...p, tableId: t.id })}>{p.first_name}{p.sample ? " · demo" : ""}</button>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
      {person && <PersonSheet person={person} tableId={person.tableId} config={config} notify={notify} dark={false}
        onClose={() => { setPerson(null); load(); }} />}
    </>
  );
}
