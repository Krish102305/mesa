import { useState } from "react";
import { api } from "./api.js";
import { Avatar, Icon, Sheet } from "./ui.jsx";
import { Socials } from "./fields.jsx";

export function PersonSheet({ person, tableId, config, onClose, notify, dark = true }) {
  const [mode, setMode] = useState(null); // null | "report" | "block"
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const p = person;
  const facts = [p.age, p.home_city && `From ${p.home_city}`,
    p.languages && `${p.languages} language${p.languages > 1 ? "s" : ""}`].filter(Boolean);

  async function send(path, body, done) {
    setBusy(true);
    try { await api(path, { method: "POST", body }); notify(done); onClose(); }
    catch (e) { notify(e.message); setBusy(false); }
  }

  return (
    <Sheet onClose={onClose} dark={dark}>
      {!mode && (
        <div className="stack">
          <div className="center" style={{ paddingTop: 4 }}>
            <div style={{ display: "inline-block" }}><Avatar person={p} size={96} /></div>
            <h2 style={{ marginTop: 12 }}>{p.first_name}</h2>
            {facts.length > 0 && <p className="muted small" style={{ marginTop: 4 }}>{facts.join(" · ")}</p>}
            {p.sample && <p style={{ marginTop: 10 }}><span className="badge">Sample traveler · demo seat</span></p>}
          </div>
          {p.bio && <p className="serif italic center" style={{ fontSize: 17 }}>“{p.bio}”</p>}
          {p.in_common?.length > 0 && (
            <div className="card" style={{ textAlign: "center" }}>
              <div className="eyebrow">In common with you</div>
              <p className="serif" style={{ fontSize: 18, marginTop: 6 }}>{p.in_common.join(" · ")}</p>
            </div>
          )}
          {p.interests?.length > 0 && (
            <div className="chips" style={{ justifyContent: "center" }}>
              {p.interests.map((i) => <span key={i} className={`pill ${p.in_common?.includes(i) ? "accent" : ""}`}>{i}</span>)}
            </div>
          )}
          {!p.interests && !p.bio && facts.length === 0 && (
            <p className="center small muted">{p.first_name} keeps their profile private. You'll find out more at the table.</p>
          )}
          {(p.instagram || p.facebook) && (
            <div className="card stack center" style={{ gap: 8 }}>
              <div className="tiny muted">{p.mutual ? "You both said yes. Stay in touch:" : `${p.first_name} shares this with the table`}</div>
              <Socials person={p} light={!dark} />
            </div>
          )}
          {p.mutual && !p.instagram && !p.facebook && <p className="center small muted">You both said yes, but {p.first_name} hasn't added Instagram or Facebook yet.</p>}
          {!p.sample && (
            <div className="row" style={{ gap: 8, paddingTop: 6 }}>
              <button className="btn ghost small grow" onClick={() => setMode("report")}><Icon name="flag" className="ic" /> Report</button>
              <button className="btn ghost small grow" onClick={() => setMode("block")}><Icon name="ban" className="ic" /> Block</button>
            </div>
          )}
        </div>
      )}
      {mode === "block" && (
        <div className="stack">
          <h2>Block {p.first_name}?</h2>
          <p className="muted">You'll never be seated together again. {p.first_name} won't be told.</p>
          <button className="btn accent block" disabled={busy}
            onClick={() => send("/block", { user_id: p.id }, `${p.first_name} is blocked.`)}>Block</button>
          <button className="btn ghost block" onClick={() => setMode(null)}>Cancel</button>
        </div>
      )}
      {mode === "report" && (
        <div className="stack">
          <h2>Report {p.first_name}</h2>
          <p className="muted small">Reports are private. If anyone is in danger, call 911 first.</p>
          <div className="chips">
            {config.report_reasons.map((r) => (
              <button key={r} className={`chip ${reason === r ? "on" : ""}`} onClick={() => setReason(r)}
                style={dark ? { background: reason === r ? "var(--night-ink)" : "transparent", color: reason === r ? "var(--night)" : "inherit", borderColor: "var(--night-line)" } : {}}>{r}</button>
            ))}
          </div>
          <textarea className="input" placeholder="What happened? (optional)" value={details} maxLength={1000}
            onChange={(e) => setDetails(e.target.value)}
            style={dark ? { background: "var(--night-3)", borderColor: "var(--night-line)" } : {}} />
          <label className="row small"><input type="checkbox" checked={alsoBlock} onChange={(e) => setAlsoBlock(e.target.checked)} /> Also block {p.first_name}</label>
          <button className="btn accent block" disabled={!reason || busy}
            onClick={() => send("/report", { user_id: p.id, table_id: tableId, reason, details, block: alsoBlock },
              "Thanks. Our team will review your report.")}>Send report</button>
          <button className="btn ghost block" onClick={() => setMode(null)}>Cancel</button>
        </div>
      )}
    </Sheet>
  );
}
