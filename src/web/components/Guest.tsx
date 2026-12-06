import { useClient } from "alepha/react";
import { useEffect, useState } from "react";

import type { GuestController } from "../../api/controllers/GuestController.ts";
import type { GuestState } from "../../api/schemas/guestStateSchema.ts";
import { FirstUseScreen } from "./FirstUseScreen.tsx";
import { LockedScreen } from "./LockedScreen.tsx";
import { ReadyScreen } from "./ReadyScreen.tsx";
import { Shell } from "./Shell.tsx";

/**
 * The guest page (F1, D-006). Reads the event password from the link fragment
 * (#k=…), exchanges it once for the device cookie, and removes it from the
 * address bar so it is not shared by accident.
 */
const Guest = () => {
  const api = useClient<GuestController>();
  const [state, setState] = useState<GuestState>();
  const [linkError, setLinkError] = useState(false);

  useEffect(() => {
    const run = async () => {
      const key = new URLSearchParams(window.location.hash.slice(1)).get("k");
      if (key !== null) {
        window.history.replaceState(
          null,
          "",
          window.location.pathname + window.location.search,
        );
      }
      // State first: it hands a locked browser its visitor cookie.
      const current = await api.getState();
      if (current.access !== "locked" || !key) {
        setState(current);
        return;
      }
      try {
        setState(await api.unlock({ body: { password: key } }));
      } catch {
        setLinkError(true);
        setState(current);
      }
    };
    run().catch(() => setState(undefined));
    // An invitation link tapped while this page is already open only changes
    // the fragment: no reload, so listen for it.
    const onHash = () => {
      run().catch(() => setState(undefined));
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [api]);

  if (!state) {
    return (
      <Shell>
        <p className="animate-pulse text-stone-400">
          Chargement de la pellicule…
        </p>
      </Shell>
    );
  }

  if (state.access === "blocked") {
    return (
      <Shell>
        <h1 className="text-2xl font-bold">Appareil bloqué</h1>
        <p className="mt-3 text-stone-300">
          L'organisateur a bloqué cet appareil. Va le voir si c'est une erreur.
        </p>
      </Shell>
    );
  }

  if (state.access === "locked") {
    return <LockedScreen linkError={linkError} onUnlocked={setState} />;
  }

  if (!state.guest?.firstName) {
    return <FirstUseScreen onDone={setState} />;
  }

  return <ReadyScreen state={state} onChange={setState} />;
};

export default Guest;
