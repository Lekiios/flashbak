import { useClient } from "alepha/react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { AlbumController } from "../../api/controllers/AlbumController.ts";
import { InstallButton } from "./InstallButton.tsx";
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
  const developing = useDevelop();
  const develop = developing.start;

  const load = useCallback(async () => {
    try {
      const next = await api.getAlbum();
      setAlbum(next);
      setFailed(false);
      if (!next.purged && next.photos.length > 0) develop();
    } catch {
      setFailed(true);
    }
  }, [api, develop]);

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
    <main
      className="min-h-dvh bg-grain-paper pr-[env(safe-area-inset-right)] pb-[max(2.5rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] font-text text-ink"
      // A tap anywhere while the prints develop skips to the album; it
      // opens nothing.
      onClickCapture={(event) => {
        if (!developing.on) return;
        event.preventDefault();
        event.stopPropagation();
        developing.skip();
      }}
    >
      {/* Sideways (D-014) the title would take a third of the height: only
          the photographers' row stays pinned, the rest scrolls away. The
          header box steps aside (contents) so that row can stick to the
          page. */}
      <header className="sticky top-0 z-10 bg-grain-paper px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-3 landscape-phone:contents">
        {/* The install button sits beside the title, the word only when
            the title keeps its room (D-007). */}
        <div className="@container flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 font-display text-xs leading-none font-bold tracking-[0.12em] text-muted-paper uppercase landscape-phone:px-4 landscape-phone:pt-[max(0.75rem,env(safe-area-inset-top))]">
              <Mark size={20} />
              Flashbak · la pellicule est développée
            </p>
            <h1 className="mt-2 font-display text-3xl leading-tight font-extrabold landscape-phone:mt-1 landscape-phone:px-4">
              {album.name}
            </h1>
            <p className="text-sm text-muted-paper landscape-phone:px-4 landscape-phone:pb-2">
              {album.photos.length} photo{album.photos.length > 1 ? "s" : ""} ·{" "}
              {photographers.length} photographe
              {photographers.length > 1 ? "s" : ""}
              {album.expiresAt && !album.purged && (
                <> · jusqu'au {day(album.expiresAt)}</>
              )}
            </p>
          </div>
          <InstallButton
            tone="morning"
            labelClass="hidden @min-[560px]:inline"
            className="shrink-0 landscape-phone:mt-[max(0.5rem,env(safe-area-inset-top))] landscape-phone:mr-4"
          />
        </div>
        {photographers.length > 1 && (
          <nav
            aria-label="Photographes"
            className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-3 landscape-phone:sticky landscape-phone:top-0 landscape-phone:z-10 landscape-phone:mx-0 landscape-phone:mt-0 landscape-phone:bg-grain-paper landscape-phone:pt-[max(0.5rem,env(safe-area-inset-top))] landscape-phone:pb-3"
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
        // Small prints in thin white frames (B8), as many columns as fit
        // (D-014): three on a phone upright, six or seven sideways.
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-2 px-3 pt-1">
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
                    // The photo develops in its white frame, staggered.
                    className={`block aspect-[3/4] w-full object-cover ${developing.on ? "animate-develop" : ""}`}
                    style={
                      developing.on
                        ? { animationDelay: `${Math.min(index, 12) * 100}ms` }
                        : undefined
                    }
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
          prev={shown[open - 1]}
          next={shown[open + 1]}
          position={`${open + 1} / ${shown.length}`}
          onPrev={open > 0 ? () => setOpen(open - 1) : undefined}
          onNext={open < shown.length - 1 ? () => setOpen(open + 1) : undefined}
          onClose={() => setOpen(undefined)}
        />
      )}
    </main>
  );
};

/** Remembers, on this phone, that the album was opened once (Q47). */
const DEVELOPED_KEY = "flashbak.developed";
/** The last print starts 1.2 s in and takes 1.3 s: about 2.5 s in all. */
const DEVELOP_MS = 2_600;

/**
 * The darkroom reveal (D-013, C): the first time this phone opens the
 * revealed album, its prints develop from dark to colour, staggered. A tap
 * skips it, reduced motion skips it, and a flag in localStorage makes every
 * later opening show the album directly. Only CSS runs: nothing waits for the
 * images, which keep loading lazily.
 */
const useDevelop = () => {
  const [on, setOn] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  /** The album has prints to show: develop them, if this is the first time. */
  const start = useCallback(() => {
    let seen = true;
    try {
      seen = localStorage.getItem(DEVELOPED_KEY) !== null;
      localStorage.setItem(DEVELOPED_KEY, "1");
    } catch {
      // Private mode without storage: no reveal rather than one every time.
    }
    if (seen || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setOn(true);
    timer.current = setTimeout(() => setOn(false), DEVELOP_MS);
  }, []);

  const skip = () => {
    clearTimeout(timer.current);
    setOn(false);
  };

  return { on, start, skip };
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

/**
 * The viewer's toss: past `threshold` px a swipe throws the print off the
 * side, tilting up to `tilt` degrees; the neighbour lies underneath at
 * `under` scale and `lean` degrees, and settles as the top one leaves. At
 * the first or last photo the print gives `band` of the finger's travel and
 * springs back.
 */
const TOSS = {
  threshold: 60,
  tilt: 16,
  under: 0.94,
  lean: 4,
  band: 0.3,
  ms: 300,
  easing: "cubic-bezier(0.2, 0.7, 0.3, 1)",
};

/** -1 goes to the previous photo, 1 to the next. */
type Way = -1 | 1;

/** One photo, full screen: swipe or arrows to move, download at full size. */
const Viewer = (props: {
  photo: Photo;
  prev?: Photo;
  next?: Photo;
  position: string;
  onPrev?: () => void;
  onNext?: () => void;
  onClose: () => void;
}) => {
  const top = useRef<HTMLDivElement>(null);
  const prevEl = useRef<HTMLDivElement>(null);
  const nextEl = useRef<HTMLDivElement>(null);
  const under = (way: Way) => (way === 1 ? nextEl : prevEl).current;
  // The finger's start and travel, and whether a toss is in the air.
  const drag = useRef<{ x0?: number; dx: number }>({ dx: 0 });
  const busy = useRef(false);

  const p = props.photo;
  const target = (way: Way) => (way === 1 ? props.next : props.prev);
  const reduced = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const width = () => top.current?.offsetWidth || window.innerWidth;
  const topAt = (x: number) =>
    `translateX(${x}px) rotate(${(x / width()) * TOSS.tilt}deg)`;
  const belowAt = (progress: number) => {
    const t = Math.min(Math.max(progress, 0), 1);
    return `scale(${TOSS.under + (1 - TOSS.under) * t}) rotate(${(1 - t) * TOSS.lean}deg)`;
  };
  /** Shows the neighbour the print is moving towards, hides the other. */
  const uncover = (way: Way | undefined) => {
    for (const w of [-1, 1] as const) {
      const el = under(w);
      if (el) el.style.visibility = w === way ? "visible" : "";
    }
  };
  /** Moves an element to `to`, animating from `from` (its end state stays). */
  const glide = (el: HTMLElement | null, from: string, to: string) => {
    if (!el) return;
    el.style.transform = to;
    return el.animate([{ transform: from }, { transform: to }], {
      duration: TOSS.ms,
      easing: TOSS.easing,
    }).finished;
  };

  // A new photo is in place: the print that was underneath is now on top,
  // already drawn, so every leftover transform goes before the next paint.
  useLayoutEffect(() => {
    for (const el of [top.current, prevEl.current, nextEl.current]) {
      if (!el) continue;
      for (const a of el.getAnimations()) a.cancel();
      el.style.transform = "";
      el.style.visibility = "";
    }
    busy.current = false;
  }, [p.id]);

  /** Throws the print towards `way`, from `x` px, then moves to that photo. */
  const toss = (way: Way, x = 0) => {
    const go = way === 1 ? props.onNext : props.onPrev;
    if (!go || busy.current) return;
    if (reduced()) return go();
    busy.current = true;
    uncover(way);
    const off = -way * (window.innerWidth + width() / 2);
    const from = belowAt(Math.abs(x) / width());
    Promise.all([
      glide(
        top.current,
        topAt(x),
        `translateX(${off}px) rotate(${-way * TOSS.tilt}deg)`,
      ),
      glide(under(way), from, belowAt(1)),
    ])
      .then(go)
      // Closed mid-air: nothing left to move.
      .catch(() => undefined);
  };

  /** Puts the print back from `x` px, covering the neighbour again. */
  const settle = (x: number) => {
    const way: Way = x < 0 ? 1 : -1;
    busy.current = true;
    Promise.all([
      glide(top.current, topAt(x), topAt(0)),
      glide(under(way), belowAt(Math.abs(x) / width()), belowAt(0)),
    ])
      .then(() => {
        uncover(undefined);
        busy.current = false;
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") props.onClose();
      if (event.key === "ArrowLeft") toss(-1);
      if (event.key === "ArrowRight") toss(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const round = buttonClass({
    tone: "morning",
    variant: "secondary",
    className: "w-14 shrink-0 px-0",
  });
  // The print and its two neighbours, keyed by photo: after a toss the one
  // that lay underneath becomes the top one without being drawn again.
  const prints = [
    { photo: props.prev, ref: prevEl, on: false },
    { photo: p, ref: top, on: true },
    { photo: props.next, ref: nextEl, on: false },
  ];
  return (
    // Sideways (D-014): the print on the left at full height, and a column
    // on the right: close, previous, Télécharger, next.
    <div
      className="fixed inset-0 z-20 flex touch-pan-y flex-col overflow-hidden bg-grain-paper px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] text-ink landscape-phone:grid landscape-phone:grid-cols-[minmax(0,1fr)_auto] landscape-phone:grid-rows-[auto_minmax(0,1fr)] landscape-phone:gap-x-5 landscape-phone:pt-[max(0.75rem,env(safe-area-inset-top))] landscape-phone:pr-[max(1.25rem,env(safe-area-inset-right))] landscape-phone:pb-[max(0.75rem,env(safe-area-inset-bottom))] landscape-phone:pl-[max(1.25rem,env(safe-area-inset-left))]"
      role="dialog"
      aria-modal="true"
      aria-label="Photo"
      onTouchStart={(event) => {
        if (busy.current) return;
        drag.current = { x0: event.touches[0]?.clientX, dx: 0 };
      }}
      onTouchMove={(event) => {
        const { x0 } = drag.current;
        const x = event.touches[0]?.clientX;
        if (x0 === undefined || x === undefined || busy.current) return;
        const dx = x - x0;
        drag.current.dx = dx;
        if (reduced() || !top.current) return;
        const way: Way = dx < 0 ? 1 : -1;
        const open = target(way) !== undefined;
        uncover(open ? way : undefined);
        top.current.style.transform = topAt(open ? dx : dx * TOSS.band);
        const el = under(way);
        if (open && el) el.style.transform = belowAt(Math.abs(dx) / width());
      }}
      onTouchEnd={() => {
        const { x0, dx } = drag.current;
        drag.current = { dx: 0 };
        if (x0 === undefined || busy.current || dx === 0) return;
        const way: Way = dx < 0 ? 1 : -1;
        const open = target(way) !== undefined;
        if (open && Math.abs(dx) > TOSS.threshold) return toss(way, dx);
        if (!reduced()) settle(open ? dx : dx * TOSS.band);
      }}
    >
      <div className="flex items-center justify-between gap-3 landscape-phone:col-start-2 landscape-phone:row-start-1 landscape-phone:flex-col-reverse landscape-phone:gap-1.5">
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
      <div className="relative min-h-0 flex-1 landscape-phone:col-start-1 landscape-phone:row-span-2 landscape-phone:row-start-1">
        {prints.map(
          ({ photo, ref, on }) =>
            photo && (
              <div
                key={photo.id}
                ref={ref}
                aria-hidden={!on}
                className={`absolute inset-x-0 inset-y-4 flex items-center justify-center landscape-phone:inset-y-2 ${
                  on ? "z-10" : "pointer-events-none invisible"
                }`}
              >
                <ViewerPrint photo={photo} />
              </div>
            ),
        )}
      </div>
      <div className="flex gap-2.5 landscape-phone:col-start-2 landscape-phone:row-start-2 landscape-phone:flex-col landscape-phone:items-center landscape-phone:justify-center">
        <button
          type="button"
          onClick={() => toss(-1)}
          disabled={!props.onPrev}
          className={round}
          aria-label="Photo précédente"
        >
          <ChevronLeftIcon />
        </button>
        <a
          href={src(p.id, "full")}
          download={fileName(p)}
          className={buttonClass({
            tone: "morning",
            className:
              "flex-1 landscape-phone:w-full landscape-phone:flex-none",
          })}
        >
          <DownloadIcon size={20} />
          Télécharger
        </a>
        <button
          type="button"
          onClick={() => toss(1)}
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

/** One developed print: the name and time written on its frame, the date
 *  stamp on screen only (downloads stay clean, B9). */
const ViewerPrint = (props: { photo: Photo }) => {
  const p = props.photo;
  return (
    <Print
      className="max-h-full max-w-full -rotate-[1.5deg]"
      caption={
        <>
          {/* Caveat's strokes overhang its box: room inside the clip
              for the last letter's tail and the descenders. */}
          <span className="truncate pr-1.5 pb-1 text-4xl leading-none font-semibold">
            {p.firstName ?? "?"}
          </span>
          <span className="shrink-0 text-2xl font-semibold text-muted-paper">
            {hour(p.capturedAt)}
          </span>
        </>
      }
    >
      <img
        src={src(p.id, "album")}
        alt=""
        // Sideways, the height left after the padding, the frame (10 px
        // on top) and the caption (4rem).
        className="block max-h-[calc(100dvh-16rem)] w-auto max-w-full object-contain landscape-phone:max-h-[calc(100dvh-6.5rem-10px-env(safe-area-inset-top)-env(safe-area-inset-bottom))]"
      />
      <DateStamp at={p.capturedAt} className="absolute right-2 bottom-1.5" />
    </Print>
  );
};
