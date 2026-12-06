import type { GuestState } from "../api/schemas/guestStateSchema.ts";

const KEY = "flashbak.state";

/**
 * The guest's last known state, so the camera opens without network (Q18):
 * the roll, the phase and the name as the server last said them. The server
 * stays the judge: shots taken offline are checked when they arrive.
 */
export const remember = (state: GuestState) => {
  if (state.access !== "guest") return;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Private mode: nothing to reopen offline, the page needs the network.
  }
};

export const recall = (): GuestState | undefined => {
  try {
    const saved = localStorage.getItem(KEY);
    return saved ? (JSON.parse(saved) as GuestState) : undefined;
  } catch {
    return undefined;
  }
};
