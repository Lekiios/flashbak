import { useClient } from "alepha/react";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { AlbumController } from "../../api/controllers/AlbumController.ts";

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
      <main className="flex min-h-dvh flex-col items-center justify-center bg-stone-950 px-6 text-center text-stone-100">
        {failed ? (
          <>
            <p className="text-stone-300">
              L'album ne s'ouvre pas. Vérifie le réseau.
            </p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-6 rounded-xl bg-amber-400 px-6 py-4 text-lg font-bold text-stone-950"
            >
              Réessayer
            </button>
          </>
        ) : (
          <p className="animate-pulse text-stone-400">
            Développement de la pellicule…
          </p>
        )}
      </main>
    );
  }

  const current = open === undefined ? undefined : shown[open];

  return (
    <main className="min-h-dvh bg-stone-950 pb-10 text-stone-100">
      <header className="sticky top-0 z-10 bg-stone-950/95 px-4 pt-5 pb-3 backdrop-blur">
        <p className="text-xs font-black tracking-widest text-amber-400">
          FLASHBAK · LA PELLICULE EST DÉVELOPPÉE
        </p>
        <h1 className="mt-1 text-2xl font-bold">{album.name}</h1>
        <p className="text-sm text-stone-400">
          {album.photos.length} photo{album.photos.length > 1 ? "s" : ""} ·{" "}
          {photographers.length} photographe
          {photographers.length > 1 ? "s" : ""}
        </p>
        {photographers.length > 1 && (
          <nav className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 text-sm">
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

      {props.pending > 0 && (
        <p className="mx-4 mb-3 rounded-lg bg-stone-900 p-3 text-sm text-stone-300">
          {props.pending} photo{props.pending > 1 ? "s" : ""} de ton téléphone
          arrive{props.pending > 1 ? "nt" : ""} encore : garde la page ouverte
          avec du réseau.
        </p>
      )}

      {album.photos.length === 0 ? (
        <p className="px-6 pt-10 text-center text-stone-400">
          Aucune photo dans cette pellicule.
        </p>
      ) : (
        <ul className="grid grid-cols-3 gap-0.5">
          {shown.map((p, index) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => setOpen(index)}
                className="block aspect-[3/4] w-full bg-stone-900"
                aria-label={`Photo de ${p.firstName ?? "?"}, ${hour(p.capturedAt)}`}
              >
                <img
                  src={src(p.id, "album")}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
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

const Chip = (props: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) => (
  <button
    type="button"
    onClick={props.onClick}
    aria-pressed={props.active}
    className={`shrink-0 rounded-full px-4 py-2 ${
      props.active
        ? "bg-amber-400 font-bold text-stone-950"
        : "bg-stone-800 text-stone-300"
    }`}
  >
    {props.children}
  </button>
);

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
  return (
    <div
      className="fixed inset-0 z-20 flex flex-col bg-black p-3"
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
      <div className="flex items-center justify-between text-sm text-stone-300">
        <span>
          {p.firstName ?? "?"} · {hour(p.capturedAt)}
        </span>
        <span className="tabular-nums text-stone-500">{props.position}</span>
      </div>
      <img
        key={p.id}
        src={src(p.id, "album")}
        alt=""
        className="mt-2 min-h-0 flex-1 object-contain"
      />
      <div className="mt-3 grid grid-cols-4 gap-2 [&>button:disabled]:opacity-30">
        <button
          type="button"
          onClick={props.onPrev}
          disabled={!props.onPrev}
          className="rounded-lg bg-stone-800 py-3 text-xl"
          aria-label="Photo précédente"
        >
          ‹
        </button>
        <a
          href={src(p.id, "full")}
          download={fileName(p)}
          className="col-span-2 rounded-lg bg-amber-400 py-3 text-center font-bold text-stone-950"
        >
          Télécharger
        </a>
        <button
          type="button"
          onClick={props.onNext}
          disabled={!props.onNext}
          className="rounded-lg bg-stone-800 py-3 text-xl"
          aria-label="Photo suivante"
        >
          ›
        </button>
      </div>
      <button
        type="button"
        onClick={props.onClose}
        className="mt-2 rounded-lg bg-stone-900 py-3 text-stone-300"
      >
        Fermer
      </button>
    </div>
  );
};
