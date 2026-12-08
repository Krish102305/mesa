// Phone/desktop notifications through the browser. They show when MESA is open in the
// background (a tab or an installed app); in the foreground the in-app toast is enough.
export const alertsSupported = () => typeof window !== "undefined" && "Notification" in window;

export function alertsState() {
  return alertsSupported() ? Notification.permission : "unsupported"; // default | granted | denied
}

export async function askForAlerts() {
  if (!alertsSupported()) return "unsupported";
  if (Notification.permission !== "default") return Notification.permission;
  try { return await Notification.requestPermission(); } catch { return "denied"; }
}

export function systemAlert(title, body) {
  try {
    if (alertsState() === "granted" && document.visibilityState !== "visible") {
      new Notification(title, { body, icon: "/favicon.svg", tag: title });
    }
  } catch { /* some mobile browsers only allow notifications from an installed app */ }
}
