import { useClient } from "alepha/react";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { AlbumController } from "../../api/controllers/AlbumController.ts";
import { buttonClass, Button } from "./ui/Button.tsx";
import { Chip } from "./ui/Chip.tsx";
import { DateStamp } from "./ui/DateStamp.tsx";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  DownloadIcon,
} from "./ui/icons.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Print } from "./ui/Print.tsx";
import { Mark } from "./ui/Wordmark.tsx";

type Album = Awaited<
  ReturnType<ReturnType<typeof useClient<AlbumController>>["getAlbum"]>
>;
type Photo = Album["photos"][number];

const src = (id: string, size: "album" | "full") =>
  `/api/album/photos/${id}/${size}`;

const hour = (iso: string) =>
  new Date(iso).toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  });

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

const fileName = (p: Photo) =>
  `flashbak-${(p.firstName ?? "photo").replace(/[^\p{L}\p{N}-]+/gu, "-")}-${p.shotNumber}.jpg`;

/**
 * The developed roll (F7, Q26): every visible photo, in the order taken,
 * filtered by photographer, each one downloadable at full size.
 */
export const AlbumScreen = (props: {
  /** Shots of this phone still on their way: they join the album soon. */
  pending: number;
}) => {
  const api = useClient<AlbumController>();
  const [album, setAlbum] = useState<Album>();
  const [failed, setFailed] = useState(false);
  const [who, setWho] = useState<string>();
  const [open, setOpen] = useState<number>();

  const load = useCallback(async () => {
    try {
      setAlbum(await api.getAlbum());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api]);

  // Late photos (sent from a phone offline at the party) may still arrive:
  // the album refreshes whenever the page comes back on screen.
  useEffect(() => {
    const refresh = async () => {
      if (!document.hidden) await load();
    };
    void refresh();
    const onShow = () => void refresh();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [load]);

  const photographers = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of album?.photos ?? []) {
      const name = p.firstName ?? "?";
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [album]);

  const shown = useMemo(
    () =>
      (album?.photos ?? []).filter(
        (p) => who === undefined || (p.firstName ?? "?") === who,
      ),
    [album, who],
  );

  if (!album) {
    return (
      <main className="fixed inset-0 flex flex-col items-center justify-center bg-grain-paper px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-center font-text text-ink">
        {failed ? (
          <>
            <p className="text-muted-paper">
              L'album ne s'ouvre pas. Vérifie le réseau.
            </p>
            <Button tone="morning" onClick={() => void load()} className="mt-6">
              Réessayer
            </Button>
          </>
        ) : (
          <p className="animate-pulse text-muted-paper">
            Développement de la pellicule…
          </p>
        )}
      </main>
    );
  }

  const current = open === undefined ? undefined : shown[open];

  return (
    <main className="min-h-dvh bg-grain-paper pb-[max(2.5rem,env(safe-area-inset-bottom))] font-text text-ink">
      <header className="sticky top-0 z-10 bg-grain-paper px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-3">
        <p className="flex items-center gap-2 font-display text-xs leading-none font-bold tracking-[0.12em] text-muted-paper uppercase">
          <Mark size={20} />
          Flashbak · la pellicule est développée
        </p>
        <h1 className="mt-2 font-display text-3xl leading-tight font-extrabold">
          {album.name}
        </h1>
        <p className="text-sm text-muted-paper">
          {album.photos.length} photo{album.photos.length > 1 ? "s" : ""} ·{" "}
          {photographers.length} photographe
          {photographers.length > 1 ? "s" : ""}
          {album.expiresAt && !album.purged && (
            <> · jusqu'au {day(album.expiresAt)}</>
          )}
        </p>
        {photographers.length > 1 && (
          <nav
            aria-label="Photographes"
            className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1"
          >
            <Chip active={who === undefined} onClick={() => setWho(undefined)}>
              Tous · {album.photos.length}
            </Chip>
            {photographers.map(([name, count]) => (
              <Chip
                key={name}
                active={who === name}
                onClick={() => setWho(name)}
              >
                {name} · {count}
              </Chip>
            ))}
          </nav>
        )}
      </header>

      {album.photos.length > 0 && <ZipButton photos={album.photos.length} />}

      {props.pending > 0 && (
        <Notice tone="morning" className="mx-4 mb-3">
          {props.pending} photo{props.pending > 1 ? "s" : ""} de ton téléphone
          arrive{props.pending > 1 ? "nt" : ""} encore : garde la page ouverte
          avec du réseau.
        </Notice>
      )}

      {album.purged ? (
        <p className="px-6 pt-10 text-center text-muted-paper">
          L'album a été effacé le {album.expiresAt ? day(album.expiresAt) : ""},
          comme prévu : les photos ne restent que quelques semaines. Ceux qui
          les ont téléchargées les ont encore.
        </p>
      ) : album.photos.length === 0 ? (
        <p className="px-6 pt-10 text-center text-muted-paper">
          Aucune photo dans cette pellicule.
        </p>
      ) : (
        // Three columns of small prints in thin white frames (B8).
        <ul className="grid grid-cols-3 gap-2 px-3 pt-1">
          {shown.map((p, index) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => setOpen(index)}
                className="block w-full rounded transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink active:scale-[0.97]"
                aria-label={`Photo de ${p.firstName ?? "?"}, ${hour(p.capturedAt)}`}
              >
                <Print thin>
                  <img
                    src={src(p.id, "album")}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="block aspect-[3/4] w-full object-cover"
                  />
                </Print>
              </button>
            </li>
          ))}
        </ul>
      )}

      {current && open !== undefined && (
        <Viewer
          photo={current}
          position={`${open + 1} / ${shown.length}`}
          onPrev={open > 0 ? () => setOpen(open - 1) : undefined}
          onNext={open < shown.length - 1 ? () => setOpen(open + 1) : undefined}
          onClose={() => setOpen(undefined)}
        />
      )}
    </main>
  );
};

/** How long between two looks at a zip being built. */
const ZIP_POLL_MS = 4_000;

const megabytes = (bytes: number) =>
  `${Math.max(1, Math.round(bytes / 1_000_000))} Mo`;

/**
 * The whole album in one download (Q27). The Pi builds the zip on the first
 * ask, which takes a minute or so for a full party: until then the button
 * says so and looks again every few seconds.
 */
const ZipButton = (props: { photos: number }) => {
  const api = useClient<AlbumController>();
  const [size, setSize] = useState<number>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const look = async () => {
      try {
        const status = await api.zipStatus();
        if (stopped) return;
        setFailed(false);
        if (status.ready) {
          setSize(status.size);
          return;
        }
        setSize(undefined);
      } catch {
        if (!stopped) setFailed(true);
      }
      timer = setTimeout(() => void look(), ZIP_POLL_MS);
    };
    void look();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [api, props.photos]);

  return (
    <div className="px-4 pb-3">
      {size === undefined ? (
        <Notice tone="morning" className="justify-center text-center">
          {failed
            ? "Le zip n'est pas joignable, nouvel essai dans un instant…"
            : "Préparation du zip de tout l'album…"}
        </Notice>
      ) : (
        <a
          href="/api/album/zip"
          download="flashbak-album.zip"
          className={buttonClass({
            tone: "morning",
            variant: "secondary",
            className: "w-full",
          })}
        >
          <DownloadIcon size={20} />
          Tout télécharger · zip {megabytes(size)}
        </a>
      )}
    </div>
  );
};

/** One photo, full screen: swipe or arrows to move, download at full size. */
const Viewer = (props: {
  photo: Photo;
  position: string;
  onPrev?: () => void;
  onNext?: () => void;
  onClose: () => void;
}) => {
  const [startX, setStartX] = useState<number>();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") props.onClose();
      if (event.key === "ArrowLeft") props.onPrev?.();
      if (event.key === "ArrowRight") props.onNext?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props]);

  const p = props.photo;
  const round = buttonClass({
    tone: "morning",
    variant: "secondary",
    className: "w-14 shrink-0 px-0",
  });
  return (
    <div
      className="fixed inset-0 z-20 flex flex-col bg-grain-paper px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] text-ink"
      role="dialog"
      aria-modal="true"
      aria-label="Photo"
      onTouchStart={(event) => setStartX(event.touches[0]?.clientX)}
      onTouchEnd={(event) => {
        const endX = event.changedTouches[0]?.clientX;
        if (startX === undefined || endX === undefined) return;
        if (endX - startX > 50) props.onPrev?.();
        if (startX - endX > 50) props.onNext?.();
        setStartX(undefined);
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-muted-paper tabular-nums">
          {props.position}
        </span>
        <button
          type="button"
          onClick={props.onClose}
          aria-label="Fermer"
          className={buttonClass({
            tone: "morning",
            className: "w-12 shrink-0 border-ink bg-ink px-0 text-paper",
          })}
        >
          <CloseIcon />
        </button>
      </div>
      {/* One developed print: the name and time written on its frame, the
          date stamp on screen only (downloads stay clean, B9). */}
      <div className="flex min-h-0 flex-1 items-center justify-center py-4">
        <Print
          className="max-h-full max-w-full -rotate-[1.5deg]"
          caption={
            <>
              <span className="truncate text-4xl leading-none font-semibold">
                {p.firstName ?? "?"}
              </span>
              <span className="shrink-0 text-2xl font-semibold text-muted-paper">
                {hour(p.capturedAt)}
              </span>
            </>
          }
        >
          <img
            key={p.id}
            src={src(p.id, "album")}
            alt=""
            className="block max-h-[calc(100dvh-16rem)] w-auto max-w-full object-contain"
          />
          <DateStamp
            at={p.capturedAt}
            className="absolute right-2 bottom-1.5"
          />
        </Print>
      </div>
      <div className="flex gap-2.5">
        <button
          type="button"
          onClick={props.onPrev}
          disabled={!props.onPrev}
          className={round}
          aria-label="Photo précédente"
        >
          <ChevronLeftIcon />
        </button>
        <a
          href={src(p.id, "full")}
          download={fileName(p)}
          className={buttonClass({ tone: "morning", className: "flex-1" })}
        >
          <DownloadIcon size={20} />
          Télécharger
        </a>
        <button
          type="button"
          onClick={props.onNext}
          disabled={!props.onNext}
          className={round}
          aria-label="Photo suivante"
        >
          <ChevronRightIcon />
        </button>
      </div>
    </div>
  );
};
