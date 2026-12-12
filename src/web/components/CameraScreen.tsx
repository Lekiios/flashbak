import { DateTimeProvider } from "alepha/datetime";
import { useInject } from "alepha/react";
import { useEffect, useRef, useState } from "react";

import {
  brightness,
  encode,
  type Encoded,
  exposureReady,
  grabFrame,
} from "../camera/capture.ts";
import { buzz, CameraSounds } from "../camera/sounds.ts";
import { cameraAlreadyAllowed, useCamera } from "../camera/useCamera.ts";
import { InstallButton } from "./InstallButton.tsx";
import { Shell } from "./Shell.tsx";
import { Shutter } from "./Shutter.tsx";
import { Band, BandVertical } from "./ui/Band.tsx";
import { Button } from "./ui/Button.tsx";
import { DateStamp } from "./ui/DateStamp.tsx";
import { CameraIcon, CheckIcon, FilmIcon, FlashIcon } from "./ui/icons.tsx";
import { LcdCounter } from "./ui/LcdCounter.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Mark, Wordmark } from "./ui/Wordmark.tsx";
import { WindWheel } from "./WindWheel.tsx";

/**
 * With the phone's light on, the camera needs a moment to adapt from the dark
 * room to the lit scene (Q33): the frame waits until the viewfinder has
 * brightened and stopped changing (`exposureReady`). The light comes on as
 * the finger touches the shutter, so most of the wait happens during the
 * press.
 */
const STEP_MS = 60;
/**
 * A touch that never becomes a shot (the system took the touch away): the
 * light goes off again. Long enough for a guest who holds the shutter.
 */
const TORCH_IDLE_MS = 10_000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const settleExposure = async (
  video: HTMLVideoElement,
  lit: { at: number; baseline: number },
) => {
  let previous = brightness(video);
  for (;;) {
    const elapsedMs = performance.now() - lit.at;
    const current = brightness(video);
    if (exposureReady({ baseline: lit.baseline, previous, current, elapsedMs }))
      return;
    previous = current;
    await wait(STEP_MS);
  }
};

/**
 * The disposable camera (F2, F4): viewfinder, big shutter, shot counter,
 * flash, and the wheel to wind before the next shot. No preview: the photo
 * goes to the lab as soon as it is taken (F5).
 */
export const CameraScreen = (props: {
  remaining: number;
  size: number;
  pending: number;
  /** Photos the whole party has taken (F6). */
  partyPhotos: number;
  /** The server could not be reached: shots wait on the phone. */
  offline: boolean;
  /** The shot the server just confirmed, for "au labo ✓" (Q16). */
  lastSent?: number;
  /** Just came from the first-use screen, which already explained the prompt. */
  autoStart: boolean;
  onShot: (shot: Encoded & { capturedAt: string }) => void;
}) => {
  const camera = useCamera();
  const sounds = useRef(new CameraSounds()).current;
  const [wound, setWound] = useState(true);
  const [flashOn, setFlashOn] = useState(true);
  const [flashing, setFlashing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [aspect, setAspect] = useState(3 / 4);
  const [failed, setFailed] = useState(false);
  const clock = useInject(DateTimeProvider);
  /** For the date stamp in the viewfinder: kept to the minute. */
  const [today, setToday] = useState(() => clock.nowMillis());
  useEffect(() => {
    const timer = setInterval(() => setToday(clock.nowMillis()), 15_000);
    return () => clearInterval(timer);
  }, [clock]);

  const { start } = camera;
  useEffect(() => {
    if (props.autoStart) {
      void start();
      return;
    }
    void cameraAlreadyAllowed().then((allowed) => {
      if (allowed) void start();
    });
  }, [props.autoStart, start]);

  /** When the light came on, and how bright the picture was before it. */
  const light = useRef<Promise<{ at: number; baseline: number }>>(undefined);
  const lightTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lightUp = async (video: HTMLVideoElement) => {
    const baseline = brightness(video);
    await camera.setTorch(true);
    return { at: performance.now(), baseline };
  };

  /** The finger touches the shutter: light up now, the shot follows on release. */
  const prime = () => {
    if (!flashOn || !camera.torch || light.current) return;
    const video = camera.videoRef.current;
    if (!video || !wound || busy || camera.status !== "live") return;
    light.current = lightUp(video);
    clearTimeout(lightTimer.current);
    lightTimer.current = setTimeout(release, TORCH_IDLE_MS);
  };

  /** The press ended without a shot: light off. */
  const release = () => {
    clearTimeout(lightTimer.current);
    if (!light.current) return;
    light.current = undefined;
    void camera.setTorch(false);
  };

  const shoot = async () => {
    const video = camera.videoRef.current;
    if (!video || !wound || busy || camera.status !== "live") return;
    setBusy(true);
    setWound(false);
    setFailed(false);
    try {
      const useTorch = flashOn && camera.torch;
      if (useTorch) {
        // Already on since the finger touched the shutter, most often.
        const lit = light.current ?? lightUp(video);
        light.current = undefined;
        clearTimeout(lightTimer.current);
        await settleExposure(video, await lit);
      }
      const capturedAt = new Date().toISOString();
      const frame = grabFrame(video);
      sounds.shutter();
      buzz(20);
      setFlashing(true);
      setTimeout(() => setFlashing(false), 350);
      if (useTorch) void camera.setTorch(false);
      // Encoding runs while the guest winds the wheel.
      props.onShot({ ...(await encode(frame)), capturedAt });
    } catch {
      setFailed(true);
      setWound(true);
    } finally {
      setBusy(false);
    }
  };

  if (camera.status === "denied") return <DeniedScreen onRetry={start} />;
  if (camera.status === "unavailable")
    return <UnavailableScreen onRetry={start} />;

  /** The viewfinder takes the stream's shape, which turns with the phone. */
  const fitTo = (video: HTMLVideoElement) => {
    if (video.videoWidth && video.videoHeight)
      setAspect(video.videoWidth / video.videoHeight);
  };

  const live = camera.status === "live";
  const ready = live && wound && !busy;

  const partyCount = (
    <>
      <FilmIcon size={18} />
      {props.partyPhotos} photo{props.partyPhotos > 1 ? "s" : ""} ce soir
    </>
  );

  const status =
    props.lastSent !== undefined ? (
      <>
        <CheckIcon size={16} className="text-ok" />
        Photo n°{props.lastSent} au labo
      </>
    ) : props.offline && props.pending > 0 ? (
      <span className="text-stamp">
        {`Hors ligne : ${props.pending} photo${props.pending > 1 ? "s" : ""} gardée${props.pending > 1 ? "s" : ""} sur ton téléphone, envoi au retour du réseau`}
      </span>
    ) : props.offline ? (
      <span className="text-stamp">
        Hors ligne : tu peux continuer à photographier
      </span>
    ) : props.pending > 0 ? (
      `${props.pending} photo${props.pending > 1 ? "s" : ""} en route vers le labo…`
    ) : null;

  return (
    // Exactly one screen high: nothing scrolls, the viewfinder takes what is
    // left. Pinned to the window, not 100dvh, which the installed app
    // measures too tall after a reload. Held sideways (D-014): a row of the
    // band down the left, the viewfinder, the controls in a column on the
    // right; nothing scrolls either.
    <main className="fixed inset-0 flex flex-col overflow-hidden bg-grain-ink font-text text-paper select-none landscape-phone:flex-row">
      {/* The printed wrapper of a disposable camera (D-013, A). The install
          button goes with it: hidden on the camera in landscape. */}
      <div className="@container shrink-0 landscape-phone:hidden">
        <Band className="flex items-end justify-between gap-3 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <Wordmark size={30} />
            <span className="font-display text-[13px] leading-none font-bold tracking-[0.12em] uppercase">
              {props.size} poses · flash inclus
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {/* The word only when the band holds it beside the wordmark
                and its line, unwrapped, and the barcode. */}
            <InstallButton labelClass="hidden @min-[440px]:inline" />
            <Barcode />
          </div>
        </Band>
      </div>
      <BandVertical className="hidden landscape-phone:flex">
        <Mark size={34} />
        <span className="mt-3 rotate-180 font-display text-[28px] leading-none font-extrabold tracking-tight uppercase [writing-mode:vertical-rl]">
          Flashbak
        </span>
      </BandVertical>

      <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-3 landscape-phone:hidden">
        <span
          className="flex items-center gap-2 text-sm text-muted-night"
          aria-live="polite"
        >
          {partyCount}
        </span>
        <LcdCounter remaining={props.remaining} size={props.size} />
      </div>

      <div
        className="flex min-h-0 flex-1 items-center justify-center px-5 py-3 landscape-phone:min-w-0 landscape-phone:px-3 landscape-phone:pt-[max(0.75rem,env(safe-area-inset-top))] landscape-phone:pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        style={{ containerType: "size" }}
      >
        {/* As large as fits, both ways, at the camera's own shape. */}
        <div
          className="relative overflow-hidden rounded-[14px] border-4 border-black bg-black"
          style={{
            aspectRatio: String(aspect),
            width: `min(100cqw, 100cqh * ${aspect})`,
          }}
        >
          <video
            ref={camera.show}
            playsInline
            muted
            autoPlay
            onLoadedMetadata={(e) => fitTo(e.currentTarget)}
            // The stream changes shape when the phone turns while it is live.
            onResize={(e) => fitTo(e.currentTarget)}
            className={`h-full w-full object-cover ${live ? "" : "invisible"}`}
          />
          {!live && (
            <IntroOverlay
              starting={camera.status === "starting"}
              onStart={start}
            />
          )}
          {live && (
            // Today's date, as a film camera prints it: on screen only, the
            // photo itself stays clean (B9).
            <DateStamp
              at={new Date(today)}
              className="absolute bottom-2.5 left-3"
            />
          )}
          {/* In landscape the party count and the status line sit over the
              viewfinder, on the wind hint's chip (D-014). */}
          <span
            className="absolute top-2.5 left-3 hidden items-center gap-1.5 rounded-sm bg-ink/75 px-2.5 py-1 text-sm text-paper landscape-phone:flex"
            aria-live="polite"
          >
            {partyCount}
          </span>
          <div className="absolute inset-x-3 bottom-10 flex flex-col items-center gap-1.5 text-center">
            {live && !wound && !busy && (
              <span className="inline-block rounded-sm bg-ink/75 px-2.5 py-1 text-sm text-paper">
                Fais tourner la molette pour la photo suivante
              </span>
            )}
            {failed && (
              <span className="hidden rounded-sm bg-ink/75 px-2.5 py-1 text-sm text-stamp landscape-phone:inline-block">
                La photo n'est pas partie, réessaie.
              </span>
            )}
            {status !== null && (
              <span
                className="hidden items-center gap-1.5 rounded-sm bg-ink/75 px-2.5 py-1 text-xs text-paper landscape-phone:inline-flex"
                aria-live="polite"
              >
                {status}
              </span>
            )}
          </div>
        </div>
      </div>

      {failed && (
        <p className="shrink-0 px-5 text-center text-sm text-stamp landscape-phone:hidden">
          La photo n'est pas partie, réessaie.
        </p>
      )}
      <p
        className="flex h-5 shrink-0 items-center justify-center gap-1.5 px-5 text-center text-xs text-muted-night landscape-phone:hidden"
        aria-live="polite"
      >
        {status}
      </p>

      {/* Sideways, two columns on the right (D-014, revised): next to the
          viewfinder the flash on top and the wheel; at the edge the counter
          on top and the shutter centred under it, a gap between the two rows. All whole at 375 px
          of height (iPhone SE). */}
      <footer className="flex shrink-0 items-end justify-between px-7 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] landscape-phone:grid landscape-phone:grid-cols-[auto_auto] landscape-phone:grid-rows-[auto_1fr] landscape-phone:items-center landscape-phone:justify-items-center landscape-phone:gap-x-4 landscape-phone:gap-y-3 landscape-phone:pt-[max(0.75rem,env(safe-area-inset-top))] landscape-phone:pr-[max(1rem,env(safe-area-inset-right))] landscape-phone:pb-[max(0.75rem,env(safe-area-inset-bottom))] landscape-phone:pl-1">
        <div className="hidden landscape-phone:col-start-2 landscape-phone:row-start-1 landscape-phone:block landscape-phone:self-start">
          <LcdCounter remaining={props.remaining} size={props.size} />
        </div>
        <div className="flex flex-col items-center gap-2 landscape-phone:col-start-1 landscape-phone:row-start-1 landscape-phone:self-start">
          <button
            type="button"
            onClick={() => setFlashOn((on) => !on)}
            aria-pressed={flashOn}
            aria-label={flashOn ? "Flash activé" : "Flash désactivé"}
            className={`flex h-14 w-14 items-center justify-center rounded-full border-2 transition-transform duration-100 active:scale-90 ${
              flashOn
                ? "border-cerise text-cerise"
                : "border-line text-muted-night/60"
            }`}
          >
            <FlashIcon />
          </button>
          <PrintedLabel>Flash</PrintedLabel>
        </div>
        <div className="flex flex-col items-center gap-2 landscape-phone:col-start-2 landscape-phone:row-start-2">
          <Shutter
            disabled={!ready}
            onPrime={prime}
            onShoot={() => void shoot()}
            onRelease={release}
          />
          <PrintedLabel>Appuie</PrintedLabel>
        </div>
        <div className="landscape-phone:col-start-1 landscape-phone:row-start-2">
          <WindWheel
            wound={wound}
            sounds={sounds}
            onWound={() => setWound(true)}
          />
        </div>
      </footer>

      {flashing && (
        <div className="pointer-events-none fixed inset-0 animate-[flash_350ms_ease-out_forwards] bg-white" />
      )}
      <style>
        {"@keyframes flash { from { opacity: 1 } to { opacity: 0 } }"}
      </style>
    </main>
  );
};

/** A label printed on the camera's body, under its control. */
const PrintedLabel = (props: { children: string }) => (
  <span className="font-display text-xs leading-none font-bold tracking-[0.12em] text-muted-night uppercase">
    {props.children}
  </span>
);

/** The barcode printed on the wrapper: decoration only. */
const Barcode = () => (
  <svg
    width="52"
    height="28"
    viewBox="0 0 64 30"
    aria-hidden="true"
    className="fill-ink"
  >
    {[
      [0, 3],
      [5, 1.5],
      [9, 4],
      [15, 1.5],
      [19, 2],
      [24, 4],
      [30, 1.5],
      [34, 3],
      [40, 1.5],
      [44, 4],
      [50, 2],
      [55, 1.5],
      [59, 5],
    ].map(([x, w]) => (
      <rect key={x} x={x} width={w} height="30" />
    ))}
  </svg>
);

/** Said before the browser's own prompt, so the guest knows to accept (F2). */
const IntroOverlay = (props: { starting: boolean; onStart: () => void }) => (
  <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 p-6 text-center">
    <CameraIcon size={44} className="text-muted-night" />
    <p className="text-muted-night">
      Ton navigateur va te demander la caméra : appuie sur{" "}
      <strong className="text-paper">Autoriser</strong>.
    </p>
    <Button printed onClick={props.onStart} disabled={props.starting}>
      {props.starting ? "…" : "Ouvrir l'appareil"}
    </Button>
  </div>
);

const DeniedScreen = (props: { onRetry: () => void }) => (
  <Shell>
    <CameraIcon size={44} className="mx-auto text-muted-night" />
    <h1 className="mt-4 font-display text-3xl leading-tight font-extrabold landscape-phone:mt-2">
      La caméra est bloquée
    </h1>
    <p className="mt-3 text-muted-night landscape-phone:mt-2">
      Flashbak a besoin de ta caméra pour prendre les photos. Pour l'autoriser :
    </p>
    <div className="mt-5 space-y-3 landscape-phone:mt-3 landscape-phone:space-y-2">
      <Notice>
        <strong className="text-paper">iPhone (Safari)</strong> : touche{" "}
        <strong className="text-paper">aA</strong> dans la barre d'adresse →
        Réglages du site web → Caméra →{" "}
        <strong className="text-paper">Autoriser</strong>, puis recharge la
        page.
      </Notice>
      <Notice>
        <strong className="text-paper">Android (Chrome)</strong> : touche le
        cadenas ou les réglages à gauche de l'adresse → Autorisations → Caméra →{" "}
        <strong className="text-paper">Autoriser</strong>.
      </Notice>
    </div>
    <div className="mt-6 flex flex-col gap-2 landscape-phone:mt-4">
      <Button onClick={props.onRetry}>Réessayer</Button>
      <Button variant="quiet" small onClick={() => location.reload()}>
        Recharger la page
      </Button>
    </div>
  </Shell>
);

const UnavailableScreen = (props: { onRetry: () => void }) => (
  <Shell>
    <CameraIcon size={44} className="mx-auto text-muted-night" />
    <h1 className="mt-4 font-display text-3xl leading-tight font-extrabold landscape-phone:mt-2">
      Pas de caméra
    </h1>
    <p className="mt-3 text-muted-night landscape-phone:mt-2">
      {window.isSecureContext
        ? "La caméra est introuvable ou déjà utilisée. Ferme les autres apps qui filment, puis réessaie."
        : "Ouvre le lien d'invitation en https, la caméra n'est pas disponible autrement."}
    </p>
    <Button
      onClick={props.onRetry}
      className="mt-6 w-full landscape-phone:mt-4"
    >
      Réessayer
    </Button>
  </Shell>
);
