import { useClient, useInject } from "alepha/react";
import { useCallback, useEffect, useState } from "react";

import type { AdminController } from "../../api/controllers/AdminController.ts";
import { buttonClass } from "../components/ui/Button.tsx";
import { Mark, Wordmark } from "../components/ui/Wordmark.tsx";
import { InstallPrompt } from "../InstallPrompt.ts";
import { statusOf } from "../statusOf.ts";
import { GuestsTab } from "./GuestsTab.tsx";
import { PhotosTab } from "./PhotosTab.tsx";
import { SettingsTab } from "./SettingsTab.tsx";
import type { EventView, GuestView, PhotoView } from "./types.ts";

/**
 * Lists and counts refresh this often while the page is on screen (Q21), and
 * at once when it comes back. 15 s, not 5: each refresh reloads every photo
 * row (D-015, until live signals replace the poll).
 */
const POLL_MS = 15_000;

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
    const refresh = () => {
      if (!document.hidden) void load().catch(() => undefined);
    };
    const timer = setInterval(refresh, POLL_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [access, load]);

  if (access === "checking") {
    return (
      <Frame>
        <p className="animate-pulse text-muted-night">Chargement…</p>
      </Frame>
    );
  }
  if (access === "browser-only") {
    return <OpenInBrowser ios={install.ios()} />;
  }
  if (access === "out") {
    return (
      <Frame>
        <h1 className="font-display text-2xl font-extrabold">
          Accès organisateur
        </h1>
        <p className="mt-3 text-muted-night">
          Ouvre ton lien secret d'organisateur sur ce téléphone.
        </p>
      </Frame>
    );
  }

  return (
    <main className="min-h-dvh bg-grain-ink pb-24 font-text text-paper">
      <header className="sticky top-0 z-10 border-b-2 border-line bg-ink px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
        <div className="flex items-center justify-between gap-3">
          <h1 className="flex items-center gap-2">
            <Wordmark size={20} />
            <span className="font-display text-sm leading-none font-bold tracking-[0.12em] text-muted-night uppercase">
              Orga
            </span>
          </h1>
          {event && (
            <span className="text-right text-sm text-muted-night">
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
              aria-current={tab === key ? "page" : undefined}
              className={`min-h-11 rounded-md border-2 py-2 transition-transform duration-100 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cerise ${
                tab === key
                  ? "border-paper bg-paper font-bold text-ink"
                  : "border-line bg-body text-muted-night"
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
    <h1 className="font-display text-2xl font-extrabold">
      Console dans le navigateur
    </h1>
    {props.ios ? (
      <p className="mt-3 text-muted-night">
        L'appli Flashbak est l'appareil photo des invités. Ouvre ton lien secret
        d'organisateur dans Safari.
      </p>
    ) : (
      <>
        <p className="mt-3 text-muted-night">
          L'appli Flashbak est l'appareil photo des invités : la console s'ouvre
          dans Chrome.
        </p>
        <a
          href={`intent://${location.host}/orga#Intent;scheme=https;package=com.android.chrome;end`}
          className={buttonClass({ className: "mt-6" })}
        >
          Ouvrir dans Chrome
        </a>
      </>
    )}
  </Frame>
);

const Frame = (props: { children: React.ReactNode }) => (
  <main className="fixed inset-0 flex items-center justify-center bg-grain-ink px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-center font-text text-paper">
    <div className="flex max-w-sm flex-col items-center">
      <Mark size={44} className="mb-5" />
      {props.children}
    </div>
  </main>
);

export default Organizer;
