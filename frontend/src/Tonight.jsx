import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import QRCode from "qrcode";
import { api, calendarFile, clock, day, mapsLink } from "./api.js";
import { systemAlert } from "./alerts.js";
import { Avatar, Icon, Logo, Sheet, Spinner } from "./ui.jsx";
import { PersonSheet } from "./People.jsx";
import StopMap from "./StopMap.jsx";
import { ChatSheet, lastSeen, useMessages } from "./Chat.jsx";
import { NightFields, Socials } from "./fields.jsx";

const STAGE_NEWS = {
  setting: "Joining closed. We're setting the tables.",
  seated: "Your table and meeting place are set! Say hi in the group chat.",
  waiting: "You're on tonight's list. We'll seat you as soon as a table fits.",
  not_seated: "Not enough travelers nearby tonight.",
};

export default function Tonight(ctx) {
  const { notify, user } = ctx;
  const [state, setState] = useState(null);
  const [skew, setSkew] = useState(0);
  const [example, setExample] = useState(null);
  const last = useRef({});

  const load = useCallback((promise) => promise.then((s) => {
    setSkew(new Date(s.now) - Date.now());
    const prev = last.current;
    const say = (text) => { notify(text); systemAlert("MESA", text); };
    if (user.notify && prev.stage && prev.stage !== s.stage) {
      if (prev.stage === "waiting" && s.stage === "seated") say("We found you a table! Say hi in the group chat.");
      else if (STAGE_NEWS[s.stage]) say(STAGE_NEWS[s.stage]);
    }
    if (user.notify && prev.unlocked && s.table && s.table.unlocked > prev.unlocked) say(`Stop ${s.table.unlocked} is revealed!`);
    if (user.notify && prev.stage === "seated" && prev.wrap === false && s.table?.wrap_open) say("That's a wrap! Rate tonight and pick who to keep in touch with.");
    if (user.notify && prev.people && s.table && s.table.size > prev.people) say("Someone new joined your table.");
    last.current = { stage: s.stage, unlocked: s.table?.unlocked, wrap: s.table?.wrap_open, people: s.table?.size };
    setState(s);
    return s;
  }).catch((e) => notify(e.message)), [notify, user.notify]);

  const refresh = useCallback(() => load(api("/tonight")), [load]);
  const act = useCallback((path, body) => load(api(path, { method: "POST", body })), [load]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 15000); // tables, reveals and tablemates' unlocks
    return () => clearInterval(t);
  }, [refresh]);

  if (!state) return <div className="evening loading"><Spinner /></div>;
  const showExample = () => api("/example").then(setExample).catch((e) => notify(e.message));
  const props = { ...ctx, state, skew, act, refresh, showExample };

  if (example) {
    return (
      <div className="evening">
        <div className="topbar">
          <button className="iconbtn" aria-label="Back" onClick={() => setExample(null)} style={{ color: "var(--night-ink)" }}><Icon name="back" /></button>
          <span className="badge" style={{ background: "#ffe58f", color: "#4a3800" }}>Example</span>
        </div>
        <div className="screen stack"><Seated {...props} table={example} /></div>
      </div>
    );
  }

  return (
    <div className="evening">
      <div className="topbar">
        <div style={{ color: "var(--night-ink)" }}><Logo /></div>
        {state.demo && <DemoClock {...props} />}
      </div>
      <div className="screen stack" key={state.stage}>
        {state.stage === "open" && <Open {...props} />}
        {state.stage === "setting" && <Setting {...props} />}
        {state.stage === "late_open" && <LateOpen {...props} />}
        {state.stage === "waiting" && <Waiting {...props} />}
        {state.stage === "not_seated" && <NotSeated {...props} />}
        {state.stage === "seated" && <Seated {...props} />}
      </div>
    </div>
  );
}

function useNow(skew) {
  const [now, setNow] = useState(() => new Date(Date.now() + skew));
  useEffect(() => {
    setNow(new Date(Date.now() + skew));
    const t = setInterval(() => setNow(new Date(Date.now() + skew)), 1000);
    return () => clearInterval(t);
  }, [skew]);
  return now;
}

function Countdown({ to, skew }) {
  const now = useNow(skew);
  const left = Math.max(0, new Date(to) - now);
  const h = Math.floor(left / 3.6e6), m = Math.floor((left % 3.6e6) / 6e4), s = Math.floor((left % 6e4) / 1000);
  return (
    <div className="countdown" aria-label="Time left">
      {h > 0 && <div><b>{h}</b><span>hr</span></div>}
      <div><b>{String(m).padStart(2, "0")}</b><span>min</span></div>
      <div><b>{String(s).padStart(2, "0")}</b><span>sec</span></div>
    </div>
  );
}

function Timeline({ times, upTo = 0 }) {
  const rows = [
    [times.join_closes, "Joining closes"],
    [times.match_at, "Tables & meeting place set · group chat opens"],
    [times.late_closes, "Late seats close (we seat late joiners as tables fit)"],
    [times.checkin_from, "Check in at the meeting place"],
    [times.start, "Stop 1 · meet your table"],
    [times.stop2, "Stop 2 · revealed by QR at the table"],
    [times.stop3, "Stop 3 · revealed by QR at the table"],
  ];
  return (
    <div className="timeline">
      {rows.map(([t, label], i) => (
        <div key={label} className={`t ${i < upTo ? "done" : ""}`}>
          <b className="serif">{clock(t)}</b> <span className="muted">· {label}</span>
        </div>
      ))}
    </div>
  );
}

function Open({ state, skew, act, user, setTab, config, setUser, notify, showExample }) {
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState(false);
  const run = async (path) => { setBusy(true); await act(path); setBusy(false); };
  const label = state.is_today ? "Tonight" : "Tomorrow night";
  const plan = config.plans.find((p) => p.id === user.plan);
  const ages = `${user.age_min}–${user.age_max >= 80 ? "80+" : user.age_max}`;

  return (
    <>
      <div className="join-hero stack">
        <div className="row between">
          <span className="eyebrow">{label} · {day(state.night, { weekday: "short", month: "short", day: "numeric" })}</span>
          <span className="pill"><Icon name="pin" />{user.neighborhood}</span>
        </div>
        {!state.joined ? (
          <>
            <h2>A table for five is waiting in <em className="italic">{user.area}</em>.</h2>
            <p className="muted">Three stops, a short walk apart. Tables are set at 6:30 AM, 12 hours before dinner, so you can chat with your group all day.</p>
            <div>
              <p className="tiny muted" style={{ marginBottom: 8 }}>Joining closes in</p>
              <Countdown to={state.times.join_closes} skew={skew} />
              <p className="tiny muted" style={{ marginTop: 10 }}>Decide later? You can still join until {clock(state.times.late_closes)}. We'll seat you as soon as a table fits.</p>
            </div>
            <button className="btn glow block big" disabled={busy} onClick={() => setPrefs(true)}>
              <Icon name="flame" className="ic" /> Find a table {state.is_today ? "tonight" : "for tomorrow"}
            </button>
          </>
        ) : (
          <>
            <h2>You're in. <em className="italic">Dress for a walk.</em></h2>
            <p className="muted">At 6:30 AM you'll see your group and the first stop, and the group chat opens.</p>
            <button className="card row" onClick={() => setPrefs(true)} style={{ width: "100%", textAlign: "left", color: "inherit" }}>
              <span style={{ fontSize: 22 }}>{{ classic: "🍷", bars: "🍸", foodie: "🥟", sober: "🍵" }[user.plan]}</span>
              <span className="grow"><b>{plan?.name}</b><span className="small muted"> · ages {ages}</span></span>
              <span className="small" style={{ color: "var(--accent-2)" }}>Change</span>
            </button>
            <div>
              <p className="tiny muted" style={{ marginBottom: 8 }}>Tables are set in</p>
              <Countdown to={state.times.match_at} skew={skew} />
            </div>
            <button className="btn ghost block" disabled={busy} onClick={() => run("/tonight/cancel")}>Can't make it? Cancel</button>
          </>
        )}
        {state.nearby_count > 0 && (
          <p className="small" style={{ color: "var(--accent-2)" }}>
            <Icon name="sparkle" className="ic" /> {state.nearby_count} {state.nearby_count === 1 ? "traveler has" : "travelers have"} joined in your area
          </p>
        )}
      </div>
      <button className="chat-btn" onClick={showExample}>
        <Icon name="sparkle" className="ic" />
        <span className="grow"><b>See an example table</b><div className="preview-line">Sample travelers, stops, map and group chat</div></span>
        <Icon name="chev" className="ic" />
      </button>
      <div className="card stack">
        <span className="eyebrow">How the day goes</span>
        <Timeline times={state.times} />
      </div>
      <div className="card row" onClick={() => setTab("profile")} style={{ cursor: "pointer" }}>
        <Icon name="shield" className="ic" />
        <p className="grow small">You choose what your table sees. Only your first name is always shown.</p>
        <Icon name="chev" className="ic" />
      </div>
      {prefs && <PrefsSheet user={user} config={config} setUser={setUser} notify={notify} joined={state.joined}
        onClose={() => setPrefs(false)} onJoin={() => run("/tonight/join")} />}
    </>
  );
}

function LateOpen({ state, skew, act, user, config, setUser, notify, showExample }) {
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState(false);
  const join = async (body) => { setBusy(true); await act("/tonight/join", body); setBusy(false); };
  return (
    <>
      <div className="join-hero stack">
        <div className="row between">
          <span className="eyebrow">Tonight · {day(state.night, { weekday: "short", month: "short", day: "numeric" })}</span>
          <span className="pill"><Icon name="pin" />{user.neighborhood}</span>
        </div>
        <h2>Free tonight after all? <em className="italic">Grab a seat.</em></h2>
        <p className="muted">Tables were set at 6:30 AM, but there's still room. Join now and we'll seat you at a table of 4 or 5 near {user.area} as soon as one fits, often right away.</p>
        <div>
          <p className="tiny muted" style={{ marginBottom: 8 }}>Late seats close in</p>
          <Countdown to={state.times.late_closes} skew={skew} />
        </div>
        <button className="btn glow block big" disabled={busy} onClick={() => setPrefs(true)}>
          <Icon name="flame" className="ic" /> Find me a table tonight
        </button>
        {state.joined_tomorrow ? (
          <p className="pill" style={{ alignSelf: "center" }}><Icon name="check" /> You're in for tomorrow night</p>
        ) : (
          <button className="btn ghost block" disabled={busy} onClick={() => join({ tomorrow: true })}>Join tomorrow night instead</button>
        )}
      </div>
      <button className="chat-btn" onClick={showExample}>
        <Icon name="sparkle" className="ic" />
        <span className="grow"><b>See an example table</b><div className="preview-line">Sample travelers, meeting place, map and group chat</div></span>
        <Icon name="chev" className="ic" />
      </button>
      <div className="card stack">
        <span className="eyebrow">How the day goes</span>
        <Timeline times={state.times} upTo={2} />
      </div>
      {prefs && <PrefsSheet user={user} config={config} setUser={setUser} notify={notify} joined={false}
        onClose={() => setPrefs(false)} onJoin={() => join()} />}
    </>
  );
}

function Waiting({ state, skew, act }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="setting">
      <div className="candle-ring" />
      <span className="eyebrow">You're on tonight's list</span>
      <h1 style={{ marginTop: 12 }}>Finding you a table…</h1>
      <p className="muted" style={{ marginTop: 10 }}>
        As soon as a table of 4 nearby has a free seat, or enough people join to start a new one, you're in.
        Your group, the meeting place and the chat show up right here.
      </p>
      <p className="tiny muted" style={{ marginTop: 22, marginBottom: 8 }}>We'll keep looking for</p>
      <div style={{ display: "flex", justifyContent: "center" }}><Countdown to={state.times.late_closes} skew={skew} /></div>
      <button className="btn ghost block" style={{ marginTop: 26 }} disabled={busy}
        onClick={async () => { setBusy(true); await act("/tonight/cancel"); setBusy(false); }}>Stop looking</button>
    </div>
  );
}

function PrefsSheet({ user, config, setUser, notify, joined, onClose, onJoin }) {
  const [form, setForm] = useState({ plan: user.plan, age_min: user.age_min, age_max: user.age_max });
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      const r = await api("/me", { method: "PUT", body: form });
      setUser(r.user);
      if (!joined) await onJoin();
      onClose();
    } catch (e) { notify(e.message); setBusy(false); }
  }
  return (
    <Sheet onClose={onClose}>
      <div className="stack">
        <h2>{joined ? "Your kind of night" : "Find a table"}</h2>
        <p className="small muted">The model seats you with travelers like you. These choices narrow it down.</p>
        <NightFields form={form} set={(patch) => setForm((f) => ({ ...f, ...patch }))} config={config} />
        <button className="btn accent block big" disabled={busy} onClick={go}>
          {joined ? "Save" : <><Icon name="flame" className="ic" /> Join</>}
        </button>
      </div>
    </Sheet>
  );
}

function Setting() {
  return (
    <div className="setting">
      <div className="candle-ring" />
      <span className="eyebrow">6:00 AM · joining closed</span>
      <h1 style={{ marginTop: 12 }}>Setting the tables…</h1>
      <p className="muted" style={{ marginTop: 10 }}>We're seating you with travelers you'll get along with. Your group and the chat show up here at 6:30 AM.</p>
    </div>
  );
}

function NotSeated({ state, act }) {
  return (
    <div className="join-hero stack" style={{ textAlign: "center", padding: "36px 24px" }}>
      <div style={{ fontSize: 44 }}>🕯️</div>
      <h2>Not enough travelers nearby tonight</h2>
      <p className="muted">We kept looking until {clock(state.times.late_closes)}, including nearby neighborhoods, but no table had room. Nothing is charged, and nobody else sees this.</p>
      {state.joined_tomorrow ? (
        <p className="pill" style={{ alignSelf: "center" }}><Icon name="check" /> You're in for tomorrow night</p>
      ) : (
        <button className="btn glow block big" onClick={() => act("/tonight/join", { tomorrow: true })}>Join tomorrow night</button>
      )}
    </div>
  );
}

// ---------- seated ----------

function Seated({ state, skew, refresh, act, config, notify, user, table }) {
  const t = table || state.table;
  const example = !!t.example;
  const [person, setPerson] = useState(null);
  const [scan, setScan] = useState(false);
  const [wrap, setWrap] = useState(false);
  const [chat, setChat] = useState(false);
  const unlockedStops = t.stops.filter((s) => s.unlocked);
  const now = useNow(skew);
  const started = !example && now >= new Date(state.times.start);

  return (
    <>
      <div>
        <span className="eyebrow">{example ? "Example · what a set table looks like" : started ? "Tonight · live" : "Your table tonight"}</span>
        <h1 style={{ marginTop: 8 }}>{started ? <>Enjoy stop {t.unlocked}<em className="italic">.</em></> : <>Meet your table<em className="italic">.</em></>}</h1>
        <p className="muted" style={{ marginTop: 6 }}>{t.plan} · {t.size} travelers · {t.area}. Tap anyone to see their profile.</p>
      </div>
      {t.note && <span className="pill accent" style={{ alignSelf: "flex-start" }}><Icon name="sparkle" />{t.note}</span>}
      <TableViz table={t} onPick={setPerson} />
      <ChatButton table={t} onOpen={() => setChat(true)} />
      {t.unlocked === 1 && <MeetCard table={t} skew={skew} act={act} notify={notify} example={example} started={started} />}
      {t.after && <AfterPlans table={t} notify={notify} example={example} />}
      <StopMap stops={unlockedStops} current={t.unlocked} />
      {t.stops.map((s) => (
        <StopCard key={s.n} stop={s} table={t} onScan={() => setScan(true)} started={started} example={example} />
      ))}
      {t.wrap_open && (
        <div className="join-hero stack center">
          <span className="eyebrow">That's a wrap</span>
          <h2>{t.feedback ? "Thanks for rating tonight" : "How was tonight?"}</h2>
          <p className="muted">Rate the night and choose who you'd like to stay in touch with. Contacts are shared only if you both say yes.</p>
          <button className="btn glow block" onClick={() => setWrap(true)}>{t.feedback ? "Update rating & contacts" : "Rate & connect"}</button>
        </div>
      )}
      <p className="tiny muted center">Stops are sample venues from NYC inspection data. They aren't partners and nothing is reserved.</p>
      {person && <PersonSheet person={person} tableId={t.id} config={config} notify={notify} onClose={() => { setPerson(null); refresh(); }} />}
      {scan && <ScanSheet state={state} refresh={refresh} notify={notify} onClose={() => setScan(false)} />}
      {wrap && <WrapSheet table={t} user={user} notify={notify} onClose={() => { setWrap(false); refresh(); }} />}
      {chat && <ChatSheet table={t} people={t.people} notify={notify} onClose={() => setChat(false)} readOnly={example} preset={example ? t.chat : undefined} />}
    </>
  );
}

function ChatButton({ table, onOpen }) {
  const [live] = useMessages(table.example ? null : table.id, 8000);
  const msgs = table.example ? table.chat : live;
  const latest = msgs[msgs.length - 1];
  const unread = table.example ? 0 : msgs.filter((m) => !m.mine && m.kind !== "system" && m.id > lastSeen(table.id)).length;
  return (
    <button className="chat-btn" onClick={onOpen}>
      <Icon name="chat" className="ic" />
      <span className="grow" style={{ minWidth: 0 }}>
        <b>Table chat</b>
        <div className="preview-line">{!latest ? "Say hi to your table" : latest.kind === "system" ? latest.body : `${latest.mine ? "You" : latest.first_name}: ${latest.body}`}</div>
      </span>
      {unread > 0 ? <span className="unread">{unread}</span> : <Icon name="chev" className="ic" />}
    </button>
  );
}

// ---------- meeting place ----------

const STATUS = (s) => (s === "here" ? "Here" : s?.startsWith("late") ? `${s.split(" ")[1]} min late` : "On the way");

function MeetCard({ table, skew, act, notify, example, started }) {
  const [busy, setBusy] = useState(false);
  const meStatus = table.me.status;
  const everyone = [{ ...table.me, first_name: "You" }, ...table.people];
  const here = everyone.filter((p) => p.status === "here").length;

  function checkIn() {
    setBusy(true);
    const send = (coords) => act("/checkin", coords).finally(() => setBusy(false));
    if (!navigator.geolocation) return send({});
    navigator.geolocation.getCurrentPosition(
      (pos) => send({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => send({}), // no location: check in on trust
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  }
  const late = async (minutes) => { setBusy(true); await act("/running-late", { minutes }); setBusy(false); };

  return (
    <div className="meet stack">
      <div className="row between">
        <span className="eyebrow">Meeting place · {clock(table.meet.time)}</span>
        {table.joined_late && <span className="badge">Joined late</span>}
      </div>
      <div>
        <h3>{table.meet.name}</h3>
        <p className="small muted"><Icon name="pin" className="ic" /> {table.meet.address}</p>
        {!started && !example && <p className="small" style={{ marginTop: 6 }}>Meet your table here in <b><InlineCountdown to={table.meet.time} skew={skew} /></b>. It's also stop 1.</p>}
      </div>
      <div className="arrivals">
        {everyone.map((p) => (
          <div key={p.id} className={`arrival ${p.status === "here" ? "here" : p.status ? "late" : ""}`}>
            <Avatar person={p} size={36} />
            <span>{p.first_name}</span>
            <small>{STATUS(p.status)}</small>
          </div>
        ))}
      </div>
      {!example && (meStatus === "here" ? (
        <p className="pill good" style={{ alignSelf: "flex-start" }}><Icon name="check" /> You're checked in · {here} of {everyone.length} here</p>
      ) : table.checkin_open ? (
        <>
          <button className="btn glow block" disabled={busy} onClick={checkIn}><Icon name="pin" className="ic" /> I'm here: check in</button>
          <div className="row wrap" style={{ gap: 6 }}>
            <span className="small muted" style={{ marginRight: 4 }}><Icon name="hourglass" className="ic" /> Running late?</span>
            {[5, 10, 15, 30].map((m) => (
              <button key={m} className="chip" disabled={busy} onClick={() => late(m)}>{m} min</button>
            ))}
          </div>
          <p className="tiny muted">Checking in tells your table you've arrived and unlocks ideas for after dinner. Your location is only used to check you're there; it isn't saved.</p>
        </>
      ) : (
        <p className="tiny muted">Check-in opens at 5:45 PM. Once you're there, you'll get ideas for after dinner.</p>
      ))}
      <div className="row" style={{ gap: 8 }}>
        <a className="btn ghost small grow" href={mapsLink(table.meet)} target="_blank" rel="noreferrer"><Icon name="walk" className="ic" /> Directions</a>
        {!example && <button className="btn ghost small grow" onClick={() => { calendarFile(table); notify("Added to your calendar download"); }}><Icon name="calAdd" className="ic" /> Calendar</button>}
      </div>
    </div>
  );
}

function AfterPlans({ table, notify, example }) {
  const [after, setAfter] = useState(table.after);
  const [busy, setBusy] = useState(false);
  useEffect(() => setAfter(table.after), [table.after]);
  async function vote(name) {
    if (example) return;
    setBusy(true);
    try {
      const r = await api("/after-vote", { method: "POST", body: { table_id: table.id, pick: after.mine === name ? null : name } });
      setAfter(r.after);
    } catch (e) { notify(e.message); }
    setBusy(false);
  }
  const groups = [...new Set(after.ideas.map((i) => i.course))];
  return (
    <div className="meet stack">
      <span className="eyebrow"><Icon name="moon" className="ic" /> After dinner</span>
      <h3>Keep the night going?</h3>
      <p className="small muted">Ideas a short walk from the meeting place. Vote, and your table sees the favorite{after.top ? "" : " as votes come in"}.</p>
      {after.top && <p className="pill accent" style={{ alignSelf: "flex-start" }}><Icon name="sparkle" /> Table favorite: {after.top}</p>}
      {groups.map((g) => (
        <div key={g} className="stack" style={{ gap: 8 }}>
          <span className="tiny muted" style={{ textTransform: "uppercase", letterSpacing: "0.08em" }}>{g}</span>
          {after.ideas.filter((i) => i.course === g).map((i) => (
            <div key={i.name} className={`idea row ${after.mine === i.name ? "on" : ""}`}>
              <div className="grow" style={{ minWidth: 0 }}>
                <b>{i.name}</b>
                <div className="tiny muted">{i.cuisine} · {i.walk} min walk · <a href={mapsLink(i)} target="_blank" rel="noreferrer">map</a></div>
              </div>
              <button className="vote" disabled={busy || example} onClick={() => vote(i.name)} aria-pressed={after.mine === i.name}>
                <Icon name="heart" fill={after.mine === i.name} /> {i.votes || 0}
              </button>
            </div>
          ))}
        </div>
      ))}
      <p className="tiny muted">Sample places from NYC inspection data, not partners. Nothing is booked.</p>
    </div>
  );
}

function InlineCountdown({ to, skew }) {
  const now = useNow(skew);
  const m = Math.max(0, Math.round((new Date(to) - now) / 60000));
  return <>{m >= 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`}</>;
}

function TableViz({ table, onPick }) {
  const everyone = [{ ...table.me, isMe: true }, ...table.people];
  const n = everyone.length;
  return (
    <div className="table-viz">
      <div className="top"><div className="flame" /></div>
      {everyone.map((p, i) => {
        const a = (Math.PI * 2 * i) / n + Math.PI / 2; // me at the bottom
        const x = 50 + Math.cos(a) * 36, y = 46 + Math.sin(a) * 36;
        return (
          <button key={p.id} className={`seat ${p.isMe ? "me" : ""}`} style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * 0.08}s` }}
            onClick={() => !p.isMe && onPick(p)} aria-label={p.isMe ? "You" : `View ${p.first_name}`}>
            <div style={{ position: "relative" }}>
              <Avatar person={p} size={56} />
              {p.sample && <span className="sample-dot">DEMO</span>}
              {p.status === "here" && <span className="here-dot" aria-label="Checked in"><Icon name="check" /></span>}
            </div>
            <span>{p.isMe ? "You" : p.first_name}</span>
          </button>
        );
      })}
    </div>
  );
}

function StopCard({ stop, table, onScan, started, example }) {
  const isNext = !stop.unlocked && stop.n === table.unlocked + 1;
  if (!stop.unlocked) {
    return (
      <div className={`stop locked ${isNext ? "next" : ""}`}>
        <div className="head">
          <div className="num">{stop.n}</div>
          <div className="grow"><div className="tiny muted">{clock(stop.time)} · {stop.course}</div>
            <h3>Revealed at the table</h3></div>
          <Icon name="lock" className="ic" />
        </div>
        <div className="body stack">
          <p className="small muted"><Icon name="walk" className="ic" /> About {stop.walk} min walk from stop {stop.n - 1}</p>
          {isNext && !example && (
            <button className="btn light block" onClick={onScan} disabled={!started}>
              <Icon name="qr" className="ic" /> {started ? "Scan the table card" : "Unlocks after 6:30 PM"}
            </button>
          )}
        </div>
      </div>
    );
  }
  const current = stop.n === table.unlocked;
  return (
    <div className="stop">
      <div className="head">
        <div className="num">{stop.n}</div>
        <div className="grow"><div className="tiny muted">{clock(stop.time)} · {stop.course}</div>
          <h3>{stop.name}</h3></div>
      </div>
      <div className="body stack">
        <div className="row wrap" style={{ gap: 6 }}>
          <span className="pill">{stop.cuisine}</span>
          {stop.walk && <span className="pill"><Icon name="walk" />{stop.walk} min walk</span>}
          <span className="pill">Sample stop</span>
        </div>
        <p className="small muted"><Icon name="pin" className="ic" /> {stop.address}</p>
        {stop.diet_note && <p className="small" style={{ color: "var(--accent-2)" }}>{stop.diet_note}</p>}
        {current && (
          <>
            <a className="btn ghost block small" href={mapsLink(stop)} target="_blank" rel="noreferrer"><Icon name="walk" className="ic" /> Walking directions</a>
            <div className="stack" style={{ paddingTop: 4 }}>
              <span className="eyebrow">Icebreakers</span>
              {stop.icebreakers.map((q) => <p key={q} className="ice">{q}</p>)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------- QR scan ----------

function ScanSheet({ state, refresh, notify, onClose }) {
  const video = useRef(null);
  const [camera, setCamera] = useState("starting"); // starting | on | off
  const [code, setCode] = useState("");
  const [card, setCard] = useState(null);
  const [busy, setBusy] = useState(false);
  const done = useRef(false);

  const submit = useCallback(async (value) => {
    if (done.current) return;
    done.current = true;
    setBusy(true);
    try {
      await api("/unlock", { method: "POST", body: { code: value } });
      await refresh(); // announces "Stop N is revealed!"
      onClose();
    } catch (e) { notify(e.message); done.current = false; setBusy(false); }
  }, [refresh, notify, onClose]);

  useEffect(() => {
    let stream, raf;
    const canvas = document.createElement("canvas");
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        video.current.srcObject = stream;
        await video.current.play();
        setCamera("on");
        const tick = () => {
          const v = video.current;
          if (v && v.videoWidth) {
            canvas.width = v.videoWidth; canvas.height = v.videoHeight;
            const g = canvas.getContext("2d", { willReadFrequently: true });
            g.drawImage(v, 0, 0);
            const hit = jsQR(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
            if (hit?.data?.startsWith("MESA:")) { submit(hit.data); return; }
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch { setCamera("off"); }
    })();
    return () => { cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [submit]);

  async function showCard() {
    try {
      const c = await api("/table-card");
      c.img = await QRCode.toDataURL(c.payload, { margin: 1, width: 440, color: { dark: "#1d1815", light: "#fffcf7" } });
      setCard(c);
    } catch (e) { notify(e.message); }
  }

  return (
    <Sheet onClose={onClose} dark>
      <div className="stack">
        <h2>Scan the table card</h2>
        <p className="muted small">Your server brings a card with a QR code. Scan it to reveal where you're walking next.</p>
        {camera !== "off" ? (
          <div className="scanner"><video ref={video} playsInline muted /><div className="frame" /></div>
        ) : (
          <div className="card center small muted">Camera isn't available. Type the 6-letter code from the card instead.</div>
        )}
        <span className="eyebrow">Or type the code</span>
        <CodeInput value={code} onChange={setCode} />
        <button className="btn glow block" disabled={code.length < 6 || busy} onClick={() => submit(code)}>Reveal the next stop</button>
        {state.demo && !card && <button className="btn ghost block small" onClick={showCard}>Demo: show the table card</button>}
        {card && (
          <div className="qr-card">
            <span className="eyebrow">Table card · {card.stop}</span>
            <img src={card.img} alt="Table QR code" />
            <p className="tiny muted">Code</p>
            <p className="serif" style={{ fontSize: 28, letterSpacing: "0.2em" }}>{card.code}</p>
            <p className="tiny muted" style={{ marginTop: 8 }}>In real life the venue shows this. Scan it from a second phone, or type the code above.</p>
          </div>
        )}
      </div>
    </Sheet>
  );
}

function CodeInput({ value, onChange }) {
  const refs = useRef([]);
  const set = (i, ch) => {
    const chars = value.padEnd(6, " ").split("");
    chars[i] = ch.toUpperCase().slice(-1) || " ";
    onChange(chars.join("").replace(/\s+$/, "").replace(/ /g, ""));
    if (ch && i < 5) refs.current[i + 1]?.focus();
  };
  return (
    <div className="code-input" onPaste={(e) => { e.preventDefault(); onChange(e.clipboardData.getData("text").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6)); }}>
      {Array.from({ length: 6 }, (_, i) => (
        <input key={i} ref={(el) => (refs.current[i] = el)} inputMode="text" autoCapitalize="characters" maxLength={2}
          value={value[i] || ""} aria-label={`Code letter ${i + 1}`} onChange={(e) => set(i, e.target.value)}
          onKeyDown={(e) => e.key === "Backspace" && !value[i] && i > 0 && refs.current[i - 1]?.focus()} />
      ))}
    </div>
  );
}

// ---------- wrap-up: rate + connect ----------

const SCORES = [["food", "The food"], ["company", "The company"], ["route", "The route & walk"], ["value", "Value for money"]];

function MiniStars({ value, onChange, label }) {
  return (
    <div className="ministars" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} className={n <= value ? "on" : ""} onClick={() => onChange(n)} aria-label={`${label}: ${n}`}><Icon name="star" fill={n <= value} /></button>
      ))}
    </div>
  );
}

export function WrapSheet({ table, user, notify, onClose, title = "How was tonight?", onLater }) {
  const [rating, setRating] = useState(0);
  const [scores, setScores] = useState({});
  const [likes, setLikes] = useState([true, true, true]);
  const [picks, setPicks] = useState(table.connects);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const real = table.people.filter((p) => !p.sample);

  async function save() {
    setBusy(true);
    try {
      await api("/feedback", { method: "POST", body: { table_id: table.id, rating, scores, stop_likes: likes, dine_again: picks, comment } });
      await api("/connect", { method: "POST", body: { table_id: table.id, user_ids: picks } });
      notify("Thanks! See you at another table.");
      onClose();
    } catch (e) { notify(e.message); setBusy(false); }
  }

  return (
    <Sheet onClose={onClose} dark>
      <div className="stack">
        <h2 className="center">{title}</h2>
        <p className="center small muted">{day(table.night)} · {table.area} · {table.plan}</p>
        <div className="stars">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} className={n <= rating ? "on" : ""} onClick={() => setRating(n)} aria-label={`${n} stars`}><Icon name="star" fill={n <= rating} /></button>
          ))}
        </div>
        {rating > 0 && (
          <div className="stack" style={{ gap: 6 }}>
            {SCORES.map(([key, label]) => (
              <div key={key} className="row">
                <span className="grow small">{label}</span>
                <MiniStars value={scores[key] || 0} label={label} onChange={(n) => setScores({ ...scores, [key]: n })} />
              </div>
            ))}
          </div>
        )}
        <span className="eyebrow">The stops</span>
        {table.stops.filter((s) => s.unlocked).map((s, i) => (
          <div key={s.n} className="row">
            <span className="grow small">{s.n}. {s.name}</span>
            <button className={`btn small ${likes[i] ? "light" : "ghost"}`} onClick={() => setLikes(likes.map((v, j) => (j === i ? !v : v)))}>
              <Icon name="thumb" className="ic" /> {likes[i] ? "Liked" : "Meh"}
            </button>
          </div>
        ))}
        <span className="eyebrow" style={{ marginTop: 18 }}>Stay in touch</span>
        <p className="small muted">Pick who you'd like to see again. Only people who pick you back see your Instagram and Facebook.</p>
        {real.length === 0 && <p className="small muted">Your tablemates tonight were sample travelers.</p>}
        {real.map((p) => (
          <button key={p.id} className="row card" style={{ textAlign: "left", width: "100%", color: "inherit" }}
            onClick={() => setPicks(picks.includes(p.id) ? picks.filter((x) => x !== p.id) : [...picks, p.id])}>
            <Avatar person={p} size={40} />
            <span className="grow"><b>{p.first_name}</b>{p.mutual && <span className="small muted"> · connected</span>}</span>
            <span className={`switch ${picks.includes(p.id) ? "on" : ""}`} />
          </button>
        ))}
        {!user.instagram && !user.facebook && (
          <p className="small" style={{ color: "var(--accent-2)" }}>Add your Instagram or Facebook in Profile so connections can find you.</p>
        )}
        <textarea className="input" placeholder="Anything we should know? (optional)" value={comment} maxLength={1000}
          onChange={(e) => setComment(e.target.value)} style={{ background: "var(--night-3)", borderColor: "var(--night-line)" }} />
        <button className="btn glow block big" disabled={!rating || busy} onClick={save}>Send</button>
        {onLater && <button className="btn ghost block small" onClick={onLater}>Don't ask about this night</button>}
      </div>
    </Sheet>
  );
}

// ---------- demo clock ----------

const MOMENTS = [
  ["05:00", "5:00 AM", "Joining is open"],
  ["06:10", "6:10 AM", "Setting tables"],
  ["06:31", "6:31 AM", "Tables set · chat"],
  ["12:00", "12:00 PM", "Join late"],
  ["17:50", "5:50 PM", "Check in · after plans"],
  ["18:31", "6:31 PM", "At stop 1"],
  ["19:31", "7:31 PM", "Scan for stop 2"],
  ["20:46", "8:46 PM", "Scan for stop 3"],
  ["21:31", "9:31 PM", "Rate & connect"],
];

function DemoClock({ state, act }) {
  const [open, setOpen] = useState(false);
  const go = async (path, body) => { await act(path, body); setOpen(false); };
  return (
    <>
      <button className="demo-pill" onClick={() => setOpen(true)}><Icon name="clock" /> Demo · {clock(state.now)}</button>
      {open && (
        <Sheet onClose={() => setOpen(false)}>
          <div className="stack">
            <h2>Demo clock</h2>
            <p className="small muted">Jump through tonight without waiting. Only you see this time. Tables form when anyone reaches 6:30 AM.</p>
            <div className="clock-grid">
              {MOMENTS.map(([at, label, sub]) => (
                <button key={at} onClick={() => go("/demo/clock", { at })}><b>{label}</b><span>{sub}</span></button>
              ))}
            </div>
            <button className="btn ghost block" onClick={() => go("/demo/clock", { at: null })}>Back to real time</button>
            <button className="btn danger block small" onClick={() => go("/demo/reset")}>Reset tonight's tables</button>
          </div>
        </Sheet>
      )}
    </>
  );
}
