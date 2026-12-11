import { useClient, useInject } from "alepha/react";
import { useCallback, useEffect, useState } from "react";

import type { AdminController } from "../../api/controllers/AdminController.ts";
import { InstallPrompt } from "../InstallPrompt.ts";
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
  const install = useInject(InstallPrompt);
  const [access, setAccess] = useState<
    "checking" | "in" | "out" | "browser-only"
  >("checking");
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
      // The console stays in the browser (D-007): the installed app is the
      // guest's camera. On Android it shares Chrome's cookies, so the login
      // above already signed Chrome in.
      if (install.standalone()) {
        setAccess("browser-only");
        return;
      }
      try {
        await load();
        setAccess("in");
      } catch (error) {
        setAccess(statusOf(error) === 401 ? "out" : "in");
      }
    };
    void start();
  }, [api, load, install]);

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
  if (access === "browser-only") {
    return <OpenInBrowser ios={install.ios()} />;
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
      <header className="sticky top-0 z-10 border-b border-stone-800 bg-stone-950/95 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 backdrop-blur">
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

/**
 * Opened in the installed app (a link the phone sent there): hands the
 * console to Chrome on Android, which an intent:// link opens directly.
 */
const OpenInBrowser = (props: { ios: boolean }) => (
  <Frame>
    <h1 className="text-xl font-bold">Console dans le navigateur</h1>
    {props.ios ? (
      <p className="mt-3 text-stone-300">
        L'appli Flashbak est l'appareil photo des invités. Ouvre ton lien secret
        d'organisateur dans Safari.
      </p>
    ) : (
      <>
        <p className="mt-3 text-stone-300">
          L'appli Flashbak est l'appareil photo des invités : la console s'ouvre
          dans Chrome.
        </p>
        <a
          href={`intent://${location.host}/orga#Intent;scheme=https;package=com.android.chrome;end`}
          className="mt-6 inline-block rounded-xl bg-amber-400 px-6 py-4 text-lg font-bold text-stone-950"
        >
          Ouvrir dans Chrome
        </a>
      </>
    )}
  </Frame>
);

const Frame = (props: { children: React.ReactNode }) => (
  <main className="fixed inset-0 flex items-center justify-center bg-stone-950 px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-center text-stone-100">
    <div className="max-w-sm">{props.children}</div>
  </main>
);

export default Organizer;
