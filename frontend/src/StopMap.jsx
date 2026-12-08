import { useEffect, useRef } from "react";
import L from "leaflet";

// A small dark map of the stops revealed so far, with a dashed walking line.
export default function StopMap({ stops, current }) {
  const el = useRef(null);
  const key = stops.map((s) => s.name).join("|");

  useEffect(() => {
    if (!stops.length) return;
    const map = L.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
    L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
      attribution: "© OpenStreetMap © CARTO", maxZoom: 19,
    }).addTo(map);
    const pts = stops.map((s) => [s.lat, s.lng]);
    if (pts.length > 1) L.polyline(pts, { color: "#e8a35a", weight: 3, dashArray: "4 8", opacity: 0.9 }).addTo(map);
    stops.forEach((s) => {
      const icon = L.divIcon({ className: "", html: `<div class="pin ${s.n === current ? "" : "past"}">${s.n}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] });
      L.marker([s.lat, s.lng], { icon }).addTo(map).bindTooltip(s.name);
    });
    if (pts.length === 1) map.setView(pts[0], 16);
    else map.fitBounds(pts, { padding: [36, 36], maxZoom: 16 });
    return () => map.remove();
  }, [key, current]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="mapbox" ref={el} />;
}
