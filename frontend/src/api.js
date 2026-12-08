// Tiny wrapper around fetch: JSON in, JSON out, errors as exceptions with a readable message.
export async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "Something went wrong. Try again.");
    err.status = res.status;
    throw err;
  }
  return data;
}

const NYC = "America/New_York";

export function clock(iso) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: NYC });
}

export function day(iso, opts = { weekday: "long", month: "short", day: "numeric" }) {
  // iso is a plain date (YYYY-MM-DD); read it at noon so time zones never shift it
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", opts);
}

export function mapsLink(stop) {
  const q = encodeURIComponent(`${stop.name}, ${stop.address}, New York`);
  const apple = /iPhone|iPad|Mac/.test(navigator.userAgent);
  return apple ? `https://maps.apple.com/?q=${q}&dirflg=w` : `https://www.google.com/maps/search/?api=1&query=${q}`;
}

export const DRINKS = ["Not at all", "Rarely", "Socially", "Often", "Very often"];
export const SMOKES = ["No", "Sometimes", "Yes"];
export const STRICT = ["Flexible", "Mostly", "Strictly"];
export const BUDGET = ["$", "$$", "$$$"];
export const SHARE_LABELS = {
  photo: "Photo", age: "Age", home_city: "Home city", languages: "Languages",
  bio: "Bio", interests: "Interests", socials: "Instagram & Facebook",
};

// A calendar file for the meeting, so it lands in the phone's calendar with a reminder.
export function calendarFile(table) {
  const start = new Date(table.meet.time);
  const end = new Date(start.getTime() + 3 * 3600e3);
  const stamp = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s) => String(s).replace(/[\\,;]/g, (c) => `\\${c}`);
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MESA//Dinner//EN", "BEGIN:VEVENT",
    `UID:mesa-table-${table.id}@mesa`, `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(`MESA dinner · meet at ${table.meet.name}`)}`,
    `LOCATION:${esc(`${table.meet.name}, ${table.meet.address}, New York`)}`,
    `DESCRIPTION:${esc(`Three stops with your table of ${table.size}. Check in on MESA when you arrive.`)}`,
    "BEGIN:VALARM", "TRIGGER:-PT45M", "ACTION:DISPLAY", "DESCRIPTION:MESA dinner soon", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ];
  const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: "mesa-dinner.ics" });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
