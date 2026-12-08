import { useEffect, useRef, useState } from "react";
import { api, clock } from "./api.js";
import { Avatar, Icon, Sheet } from "./ui.jsx";

const seenKey = (id) => `mesa-chat-seen-${id}`;

export function lastSeen(tableId) {
  try { return Number(localStorage.getItem(seenKey(tableId)) || 0); } catch { return 0; }
}

function markSeen(tableId, id) {
  try { localStorage.setItem(seenKey(tableId), String(id)); } catch { /* private mode */ }
}

// Keeps a table's messages fresh while mounted (polls every few seconds).
export function useMessages(tableId, every = 5000) {
  const [messages, setMessages] = useState([]);
  const last = useRef(0);
  useEffect(() => {
    if (!tableId) return undefined;
    let alive = true;
    const pull = () => api(`/tables/${tableId}/messages?after=${last.current}`).then((r) => {
      if (!alive || !r.messages.length) return;
      last.current = r.messages[r.messages.length - 1].id;
      setMessages((m) => [...m, ...r.messages]);
    }).catch(() => {});
    pull();
    const t = setInterval(pull, every);
    return () => { alive = false; clearInterval(t); };
  }, [tableId, every]);
  const add = (more) => {
    if (!more.length) return;
    last.current = more[more.length - 1].id;
    setMessages((m) => [...m, ...more.filter((x) => !m.some((y) => y.id === x.id))]);
  };
  return [messages, add];
}

export function ChatSheet({ table, people, onClose, notify, readOnly = false, preset }) {
  const [live, add] = useMessages(readOnly ? null : table.id, 3000);
  const messages = preset || live;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  const byId = Object.fromEntries([table.me, ...people].map((p) => [p.id, p]));

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
    if (!readOnly && messages.length) markSeen(table.id, messages[messages.length - 1].id);
  }, [messages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      const after = messages.length ? messages[messages.length - 1].id : 0;
      const r = await api(`/tables/${table.id}/messages`, { method: "POST", body: { body: text, after } });
      add(r.messages);
      setText("");
    } catch (err) { notify(err.message); }
    setBusy(false);
  }

  return (
    <Sheet onClose={onClose} dark>
      <div className="chat">
        <div className="chat-head row">
          <div className="faces">{people.slice(0, 5).map((p) => <Avatar key={p.id} person={p} size={30} />)}</div>
          <div className="grow"><b>Your table</b><div className="tiny muted">{people.length + 1} people · only your table can read this</div></div>
          <button className="iconbtn" onClick={onClose} aria-label="Close chat" style={{ color: "var(--night-ink)" }}><Icon name="close" /></button>
        </div>
        <div className="chat-body">
          <p className="tiny muted center" style={{ margin: "6px 0 14px" }}>
            Tables were set 12 hours early so you can say hi. Be kind, and keep plans in public places.
          </p>
          {messages.length === 0 && <p className="center small muted">No messages yet. Say hi 👋</p>}
          {messages.map((m, i) => {
            if (m.kind === "system") return <div key={m.id} className="sys">{m.body} · {clock(m.at)}</div>;
            const prev = messages[i - 1];
            const next = messages[i + 1];
            const first = !prev || prev.user_id !== m.user_id || prev.kind === "system";
            const who = byId[m.user_id] || { id: m.user_id, first_name: m.first_name };
            return (
              <div key={m.id} className={`msg ${m.mine ? "mine" : ""} ${first ? "first" : ""}`}>
                {!m.mine && <div className="msg-av">{first && <Avatar person={who} size={28} />}</div>}
                <div>
                  {first && !m.mine && <div className="msg-name">{m.first_name}{m.sample && <span className="badge">demo</span>}</div>}
                  <div className="bubble">{m.body}</div>
                  {(!next || next.user_id !== m.user_id || next.kind === "system") && <div className="msg-time">{clock(m.at)}</div>}
                </div>
              </div>
            );
          })}
          <div ref={end} />
        </div>
        {readOnly ? (
          <p className="tiny muted center" style={{ padding: 12 }}>This is an example chat. Your real table's chat opens when tables are set.</p>
        ) : (
          <form className="chat-input row" onSubmit={send}>
            <input className="input grow" value={text} maxLength={500} placeholder="Message your table" onChange={(e) => setText(e.target.value)} />
            <button className="send" disabled={busy || !text.trim()} aria-label="Send"><Icon name="send" /></button>
          </form>
        )}
      </div>
    </Sheet>
  );
}
