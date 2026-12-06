/** Where the party stands, from the guests' point of view (F9, F7). */
export type EventPhase = "before" | "open" | "closed" | "revealed";

export interface EventTimes {
  sessionStartsAt?: string | null;
  sessionEndsAt?: string | null;
  revealAt?: string | null;
}

/**
 * The phase at `now` for these times. Shared by the server and the
 * organizer console, so the console can tell what a save will change.
 */
export const phaseAt = (times: EventTimes, now: number): EventPhase => {
  const at = (value?: string | null) => (value ? Date.parse(value) : undefined);
  const reveal = at(times.revealAt);
  if (reveal !== undefined && now >= reveal) return "revealed";
  // The session opens only at a start the organizer chose ("Ouvrir" sets
  // it to now): no start, as on a new event or after "Tout effacer", is
  // not open.
  const start = at(times.sessionStartsAt);
  if (start === undefined || now < start) return "before";
  const end = at(times.sessionEndsAt);
  if (end !== undefined && now >= end) return "closed";
  return "open";
};
