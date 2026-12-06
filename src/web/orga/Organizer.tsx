import { useClient } from "alepha/react";
import { useCallback, useEffect, useState } from "react";

import type { AdminController } from "../../api/controllers/AdminController.ts";
import { statusOf } from "../statusOf.ts";
import { GuestsTab } from "./GuestsTab.tsx";
import { PhotosTab } from "./PhotosTab.tsx";
import { SettingsTab } from "./SettingsTab.tsx";
import type { EventView, GuestView, PhotoView } from "./types.ts";

/** Lists and counts refresh this often while the page is on screen (Q21). */
const POLL_MS = 5_000;

type Tab = "settings" | "guests" | "photos";

/**
 * The organizer console (F9, E4), opened by the secret link
 * `/orga#t=<ADMIN_TOKEN>`. The token is traded once for a cookie and removed
 * from the address bar.
 */
const Organizer = () => {
  const api = useClient<AdminController>();
  const [access, setAccess] = useState<"checking" | "in" | "out">("checking");
  const [tab, setTab] = useState<Tab>("guests");
  const [event, setEvent] = useState<EventView>();
  const [guests, setGuests] = useState<GuestView[]>([]);
  const [photos, setPhotos] = useState<PhotoView[]>([]);

  const load = useCallback(async () => {
    const [e, g, p] = await Promise.all([
      api.getEvent({ headers: {} }),
      api.listGuests({ headers: {} }),
      api.listPhotos({ headers: {} }),
    ]);
    setEvent(e);
    setGuests(g.guests);
    setPhotos(p.photos);
  }, [api]);

  useEffect(() => {
    const start = async () => {
      const token = new URLSearchParams(location.hash.slice(1)).get("t");
      if (token) {
        history.replaceState(null, "", location.pathname);
        await api.login({ body: { token } }).catch(() => undefined);
      }
      try {
        await load();
        setAccess("in");
      } catch (error) {
        setAccess(statusOf(error) === 401 ? "out" : "in");
      }
    };
    void start();
  }, [api, load]);

  useEffect(() => {
    if (access !== "in") return;
    const timer = setInterval(() => {
      if (!document.hidden) void load().catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [access, load]);

  if (access === "checking") {
    return <Frame>Chargement…</Frame>;
  }
  if (access === "out") {
    return (
      <Frame>
        <h1 className="text-xl font-bold">Accès organisateur</h1>
        <p className="mt-3 text-stone-300">
          Ouvre ton lien secret d'organisateur sur ce téléphone.
        </p>
      </Frame>
    );
  }

  return (
    <main className="min-h-dvh bg-stone-950 pb-24 text-stone-100">
      <header className="sticky top-0 z-10 border-b border-stone-800 bg-stone-950/95 px-4 pt-4 pb-3 backdrop-blur">
        <div className="flex items-baseline justify-between">
          <h1 className="font-black tracking-widest text-amber-400">
            FLASHBAK · ORGA
          </h1>
          {event && (
            <span className="text-sm text-stone-400">
              {phaseLabel[event.phase] ?? event.phase} · {event.photos}/
              {event.photoCap} photos
            </span>
          )}
        </div>
        <nav className="mt-3 grid grid-cols-3 gap-2 text-sm">
          {(
            [
              ["guests", `Invités (${guests.length})`],
              ["photos", `Photos (${photos.length})`],
              ["settings", "Réglages"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-lg py-2 ${
                tab === key
                  ? "bg-amber-400 font-bold text-stone-950"
                  : "bg-stone-800 text-stone-300"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>
      <div className="px-4 pt-4">
        {tab === "guests" && <GuestsTab guests={guests} onChange={setGuests} />}
        {tab === "photos" && <PhotosTab photos={photos} onChange={load} />}
        {tab === "settings" && event && (
          <SettingsTab event={event} onChange={setEvent} onReset={load} />
        )}
      </div>
    </main>
  );
};

const phaseLabel: Record<string, string> = {
  before: "Pas commencé",
  open: "En cours",
  closed: "Terminé",
  revealed: "Révélé",
};

const Frame = (props: { children: React.ReactNode }) => (
  <main className="flex min-h-dvh items-center justify-center bg-stone-950 px-6 text-center text-stone-100">
    <div className="max-w-sm">{props.children}</div>
  </main>
);

export default Organizer;
