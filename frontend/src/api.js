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
