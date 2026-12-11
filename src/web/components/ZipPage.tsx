import { useClient } from "alepha/react";
import { useEffect, useState } from "react";

import type { AlbumController } from "../../api/controllers/AlbumController.ts";
import type { GuestController } from "../../api/controllers/GuestController.ts";
import { statusOf } from "../statusOf.ts";
import { Shell } from "./Shell.tsx";

/** How long between two looks at a zip being built. */
const POLL_MS = 4_000;

type State =
  | { step: "opening" }
  | { step: "building"; photos?: number }
  | { step: "ready"; size: number; photos: number }
  | { step: "early" }
  | { step: "refused" }
  | { step: "offline" };

/**
 * The zip link the organizer shares (`/zip#k=<password>`, Q27): the password
 * from the fragment gets this browser in, like the invitation link, then the
 * whole album downloads as soon as the Pi has built the zip.
 */
const ZipPage = () => {
  const guests = useClient<GuestController>();
  const album = useClient<AlbumController>();
  const [state, setState] = useState<State>({ step: "opening" });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const look = async () => {
      try {
        const status = await album.zipStatus();
        if (stopped) return;
        if (status.ready && status.size !== undefined) {
          setState({ step: "ready", size: status.size, photos: status.photos });
          // The download starts by itself; the button stays for a retry.
          location.assign("/api/album/zip");
          return;
        }
        setState({ step: "building", photos: status.photos });
      } catch (error) {
        if (stopped) return;
        const status = statusOf(error);
        if (status === 403) return setState({ step: "early" });
        if (status === 401) return setState({ step: "refused" });
        setState({ step: "offline" });
      }
      timer = setTimeout(() => void look(), POLL_MS);
    };

    const start = async () => {
      const password = new URLSearchParams(location.hash.slice(1)).get("k");
      if (password) {
        history.replaceState(null, "", location.pathname);
        // Already in on this phone, or a wrong password: the status says.
        await guests.unlock({ body: { password } }).catch(() => undefined);
      }
      await look();
    };
    void start();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [album, guests]);

  return (
    <Shell install={false}>
      <p className="text-xs font-black tracking-widest text-amber-400">
        FLASHBAK
      </p>
      <h1 className="mt-2 text-2xl font-bold">L'album en zip</h1>
      {state.step === "opening" && (
        <p className="mt-4 animate-pulse text-stone-400">Ouverture…</p>
      )}
      {state.step === "building" && (
        <p className="mt-4 animate-pulse text-stone-300">
          Préparation du zip
          {state.photos ? ` de ${state.photos} photos` : ""}… Le téléchargement
          démarre tout seul, garde la page ouverte.
        </p>
      )}
      {state.step === "ready" && (
        <>
          <p className="mt-4 text-stone-300">
            {state.photos} photos, en grand et en petit. Le téléchargement a
            commencé ; sinon :
          </p>
          <a
            href="/api/album/zip"
            download="flashbak-album.zip"
            className="mt-6 block rounded-xl bg-amber-400 py-4 text-lg font-bold text-stone-950"
          >
            Télécharger · {Math.max(1, Math.round(state.size / 1_000_000))} Mo
          </a>
        </>
      )}
      {state.step === "early" && (
        <p className="mt-4 text-stone-300">
          L'album n'est pas encore révélé. Reviens avec ce lien après la
          révélation.
        </p>
      )}
      {state.step === "refused" && (
        <p className="mt-4 text-stone-300">
          Ce lien ne fonctionne pas. Demande le lien du zip à l'organisateur.
        </p>
      )}
      {state.step === "offline" && (
        <p className="mt-4 text-stone-300">
          Pas de réseau. Réessaie dans un instant.
        </p>
      )}
      <a href="/" className="mt-8 block text-sm text-stone-400 underline">
        Voir l'album en ligne
      </a>
    </Shell>
  );
};

export default ZipPage;
