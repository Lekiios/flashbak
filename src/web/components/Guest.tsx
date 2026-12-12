import { useClient } from "alepha/react";
import { useEffect, useState } from "react";

import type { GuestController } from "../../api/controllers/GuestController.ts";
import type { GuestState } from "../../api/schemas/guestStateSchema.ts";
import { useShotQueue } from "../camera/useShotQueue.ts";
import { recall, remember } from "../lastState.ts";
import { AlbumScreen } from "./AlbumScreen.tsx";
import { CameraScreen } from "./CameraScreen.tsx";
import { FirstUseScreen } from "./FirstUseScreen.tsx";
import { LockedScreen } from "./LockedScreen.tsx";
import { ReadyScreen } from "./ReadyScreen.tsx";
import { Shell } from "./Shell.tsx";
import { Button } from "./ui/Button.tsx";
import { BlockIcon } from "./ui/icons.tsx";

/** How often a guest's page asks for the shared count and its roll. */
const POLL_MS = 5_000;

/**
 * The guest page (F1, D-006). Reads the event password from the link fragment
 * (#k=…), exchanges it once for the device cookie, and removes it from the
 * address bar so it is not shared by accident. Without network it opens on
 * the last known state, and shots wait on the phone (D-005).
 */
const Guest = () => {
  const api = useClient<GuestController>();
  const [state, setState] = useState<GuestState>();
  const [linkError, setLinkError] = useState(false);
  const [justJoined, setJustJoined] = useState(false);
  const [offline, setOffline] = useState(false);
  const [noNetwork, setNoNetwork] = useState(false);
  const [lastSent, setLastSent] = useState<number>();

  const refresh = () => {
    api
      .getState()
      .then((fresh) => {
        setState(fresh);
        setOffline(false);
      })
      .catch(() => setOffline(true));
  };

  useEffect(() => {
    if (state) remember(state);
  }, [state]);

  // "Photo n°3 au labo ✓" for a moment after the server confirms it (Q16).
  useEffect(() => {
    if (lastSent === undefined) return;
    const timer = setTimeout(() => setLastSent(undefined), 2_500);
    return () => clearTimeout(timer);
  }, [lastSent]);
  const shots = useShotQueue((event) => {
    if (event.type === "stored") {
      setLastSent(event.shotNumber);
      setOffline(false);
      setState((prev) =>
        prev?.guest
          ? {
              ...prev,
              guest: {
                ...prev.guest,
                roll: event.roll,
                partyPhotos: prev.guest.partyPhotos + 1,
              },
            }
          : prev,
      );
    }
    // Roll full or session over: the server knows best, ask it.
    if (event.type === "refused") refresh();
  });

  // Every few seconds while the page is on screen: the party's photo count
  // (F6), and the organizer's changes to the roll, the session or the block
  // (F9). A blocked phone keeps asking too, so an unblock shows without
  // reopening the app; and coming back to the page asks at once.
  const watched = state?.access === "guest" || state?.access === "blocked";
  useEffect(() => {
    if (!watched) return;
    const timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [watched]);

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
    run().catch(() => {
      // No network: the last known state, if this phone was here before.
      const saved = recall();
      if (saved) {
        setState(saved);
        setOffline(true);
      } else {
        setNoNetwork(true);
      }
    });
    // An invitation link tapped while this page is already open only changes
    // the fragment: no reload, so listen for it.
    const onHash = () => {
      run().catch(() => setState(undefined));
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [api]);

  if (!state && noNetwork) {
    return (
      <Shell>
        <h1 className="font-display text-3xl leading-tight font-extrabold">
          Pas de réseau
        </h1>
        <p className="mt-3 text-muted-night landscape-phone:mt-2">
          Il faut du réseau la première fois. Approche-toi du Wi-Fi ou active
          les données, puis réessaie.
        </p>
        <Button
          onClick={() => location.reload()}
          className="mt-6 w-full landscape-phone:mt-4"
        >
          Réessayer
        </Button>
      </Shell>
    );
  }

  if (!state) {
    return (
      <Shell>
        <p className="animate-pulse text-muted-night">
          Chargement de la pellicule…
        </p>
      </Shell>
    );
  }

  if (state.access === "blocked") {
    return (
      <Shell>
        <BlockIcon size={44} className="mx-auto text-muted-night" />
        <h1 className="mt-4 font-display text-3xl leading-tight font-extrabold landscape-phone:mt-2">
          Appareil bloqué
        </h1>
        <p className="mt-3 text-muted-night landscape-phone:mt-2">
          L'organisateur a bloqué cet appareil. Va le voir si c'est une erreur.
        </p>
      </Shell>
    );
  }

  if (state.access === "locked") {
    return <LockedScreen linkError={linkError} onUnlocked={setState} />;
  }

  // The same link leads to the album once it is revealed (F7): no first name
  // is needed to look, only to shoot.
  if (state.event.phase === "revealed") {
    return <AlbumScreen pending={shots.pending} />;
  }

  if (!state.guest?.firstName) {
    return (
      <FirstUseScreen
        onDone={(next) => {
          setJustJoined(true);
          setState(next);
        }}
      />
    );
  }

  // Shots taken but not yet counted by the server still come off the roll.
  const roll = state.guest.roll;
  const remaining = Math.max(0, roll.remaining - shots.pending);

  if (state.event.phase === "open" && remaining > 0) {
    return (
      <CameraScreen
        remaining={remaining}
        size={roll.size}
        pending={shots.pending}
        autoStart={justJoined}
        partyPhotos={state.guest.partyPhotos}
        offline={offline}
        lastSent={lastSent}
        onShot={(shot) =>
          shots.add({
            clientId: crypto.randomUUID(),
            shotNumber: roll.used + shots.pending + 1,
            ...shot,
          })
        }
      />
    );
  }

  return (
    <ReadyScreen
      state={state}
      remaining={remaining}
      pending={shots.pending}
      onChange={setState}
    />
  );
};

export default Guest;
