/** An ISO time as a `datetime-local` input wants it, in the phone's zone. */
export const toLocalInput = (iso?: string) => {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
};

/** A `datetime-local` value back to ISO; empty clears the time. */
export const fromLocalInput = (value: string) =>
  value ? new Date(value).toISOString() : null;

/** "à l'instant", "il y a 4 min", "il y a 2 h". */
export const ago = (now: number, iso?: string) => {
  if (!iso) return "pas encore de photo";
  const minutes = Math.round((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  return `il y a ${Math.round(minutes / 60)} h`;
};

export const when = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString("fr-FR", {
        weekday: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

/**
 * "Open now": starts the session now and clears an end or a reveal already
 * passed, which would otherwise keep it closed. A time still to come stays.
 */
export const openNowPatch = (
  event: { sessionEndsAt?: string; revealAt?: string },
  now: number,
) => {
  const passed = (iso?: string) => iso !== undefined && Date.parse(iso) <= now;
  return {
    sessionStartsAt: new Date(now).toISOString(),
    ...(passed(event.sessionEndsAt) ? { sessionEndsAt: null } : {}),
    ...(passed(event.revealAt) ? { revealAt: null } : {}),
  };
};

/** "mardi 5 janvier à 19:35": a date far enough away to need its month. */
export const longDate = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
