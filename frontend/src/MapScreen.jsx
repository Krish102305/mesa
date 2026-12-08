import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { api, mapsLink } from "./api.js";
import { Icon, Spinner } from "./ui.jsx";

const KINDS = [
  ["all", "Everything"], ["bar", "Bars"], ["dinner", "Dinner"], ["dessert", "Dessert"],
];
const COLORS = { bar: "#7b3f6e", dinner: "#c9502a", dessert: "#d99a2b" };

// Full-screen map: where you're staying, places nearby, and tonight's route.
export default function MapScreen({ notify }) {
  const el = useRef(null);
  const map = useRef(null);
  const layers = useRef({});
  const [data, setData] = useState(null);
  const [tonight, setTonight] = useState(null);
  const [kind, setKind] = useState("all");
  const [picked, setPicked] = useState(null);

  useEffect(() => {
    Promise.all([api("/map"), api("/tonight")]).then(([m, t]) => { setData(m); setTonight(t); })
      .catch((e) => notify(e.message));
  }, [notify]);

  // build the map once
  useEffect(() => {
    if (!data || map.current) return;
    const m = L.map(el.current, { zoomControl: false }).setView([data.center.lat, data.center.lng], 15);
    L.control.zoom({ position: "bottomright" }).addTo(m);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors", maxZoom: 19,
    }).addTo(m);
    L.circle([data.center.lat, data.center.lng], { radius: 380, color: "#c9502a", weight: 1.5, fillOpacity: 0.06, dashArray: "4 6" }).addTo(m);
    L.marker([data.center.lat, data.center.lng], {
      icon: L.divIcon({ className: "", html: '<div class="you-pin"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }),
    }).addTo(m).bindTooltip(`You're staying in ${data.neighborhood}`);
    m.on("click", () => setPicked(null));
    map.current = m;
    return () => { m.remove(); map.current = null; };
  }, [data]);

  // places, filtered
  useEffect(() => {
    const m = map.current;
    if (!m || !data) return;
    layers.current.spots?.remove();
    const group = L.layerGroup();
    data.spots.filter((s) => kind === "all" || s.kind === kind).forEach((s) => {
      L.circleMarker([s.lat, s.lng], { radius: 7, color: "#fff", weight: 2, fillColor: COLORS[s.kind], fillOpacity: 0.95 })
        .on("click", (e) => { L.DomEvent.stopPropagation(e); setPicked(s); })
        .addTo(group);
    });
    group.addTo(m);
    layers.current.spots = group;
  }, [data, kind]);

  // tonight's route
  useEffect(() => {
    const m = map.current;
    const t = tonight?.table;
    if (!m || !t) return;
    layers.current.route?.remove();
    const group = L.layerGroup();
    const open = t.stops.filter((s) => s.unlocked);
    if (open.length > 1) L.polyline(open.map((s) => [s.lat, s.lng]), { color: "#1d1815", weight: 4, dashArray: "2 9", lineCap: "round" }).addTo(group);
    open.forEach((s) => {
      L.marker([s.lat, s.lng], {
        zIndexOffset: 1000,
        icon: L.divIcon({ className: "", html: `<div class="route-pin">${s.n}</div>`, iconSize: [34, 34], iconAnchor: [17, 17] }),
      }).on("click", (e) => { L.DomEvent.stopPropagation(e); setPicked({ ...s, kind: "stop" }); }).addTo(group);
    });
    const next = t.stops.find((s) => s.hint);
    if (next) {
      L.circle([next.hint.lat, next.hint.lng], { radius: next.hint.radius, color: "#1d1815", weight: 2, dashArray: "6 8", fillColor: "#e8a35a", fillOpacity: 0.12 })
        .bindTooltip(`Stop ${next.n} is somewhere in here`, { permanent: true, direction: "top", className: "hint-tip" }).addTo(group);
    }
    group.addTo(m);
    layers.current.route = group;
    if (open.length) m.fitBounds(L.latLngBounds(open.map((s) => [s.lat, s.lng])).pad(0.6), { maxZoom: 16 });
  }, [tonight, data]);

  if (!data) return <div className="loading"><Spinner /></div>;
  const t = tonight?.table;

  return (
    <div className="mapscreen">
      <div ref={el} className="bigmap" />
      <div className="map-top">
        <div className="map-title">
          <b className="serif">{data.area}</b>
          <span className="tiny muted">{t ? `Your ${t.plan.toLowerCase()} · ${t.unlocked} of 3 stops revealed` : `${data.spots.length} sample spots near ${data.neighborhood}`}</span>
        </div>
        <div className="chips map-chips">
          {KINDS.map(([k, label]) => (
            <button key={k} className={`chip ${kind === k ? "on" : ""}`} onClick={() => setKind(k)}>
              {k !== "all" && <i className="dot" style={{ background: COLORS[k] }} />}{label}
            </button>
          ))}
        </div>
      </div>
      {picked && (
        <div className="map-card card">
          <div className="row between">
            <div className="grow">
              <div className="tiny muted">{picked.kind === "stop" ? `Stop ${picked.n} · ${picked.course}` : `${picked.cuisine} · sample spot`}</div>
              <h3>{picked.name}</h3>
              <p className="small muted"><Icon name="pin" className="ic" /> {picked.address}</p>
            </div>
            <button className="iconbtn" onClick={() => setPicked(null)} aria-label="Close"><Icon name="close" /></button>
          </div>
          <a className="btn block small" href={mapsLink(picked)} target="_blank" rel="noreferrer" style={{ marginTop: 10 }}>
            <Icon name="walk" className="ic" /> Directions
          </a>
        </div>
      )}
    </div>
  );
}
