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

  const live = camera.status === "live";
  const ready = live && wound && !busy;

  return (
    // Exactly one screen high: nothing scrolls, the viewfinder takes what is
    // left. Pinned to the window, not 100dvh, which the installed app
    // measures too tall after a reload.
    <main className="fixed inset-0 flex flex-col overflow-hidden bg-stone-900 text-stone-100 select-none">
      <header className="flex shrink-0 items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex flex-col">
          <span className="text-sm font-black tracking-[0.3em] text-amber-400">
            FLASHBAK
          </span>
          <span className="text-xs text-stone-400" aria-live="polite">
            🎞️ {props.partyPhotos} photo{props.partyPhotos > 1 ? "s" : ""} ce
            soir
          </span>
        </div>
        <InstallButton />
        <Counter remaining={props.remaining} size={props.size} />
      </header>

      <div
        className="flex min-h-0 flex-1 items-center justify-center px-5 py-3"
        style={{ containerType: "size" }}
      >
        {/* As large as fits, both ways, at the camera's own shape. */}
        <div
          className="relative overflow-hidden rounded-2xl border-4 border-stone-950 bg-black shadow-inner"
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
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (v.videoWidth && v.videoHeight)
                setAspect(v.videoWidth / v.videoHeight);
            }}
            className={`h-full w-full object-cover ${live ? "" : "invisible"}`}
          />
          {!live && (
            <IntroOverlay
              starting={camera.status === "starting"}
              onStart={start}
            />
          )}
          {live && !wound && !busy && (
            <div className="absolute inset-x-0 bottom-3 text-center text-sm text-amber-200 drop-shadow">
              Fais tourner la molette pour la photo suivante
            </div>
          )}
        </div>
      </div>

      {failed && (
        <p className="shrink-0 px-5 text-center text-sm text-amber-300">
          La photo n'est pas partie, réessaie.
        </p>
      )}
      <p
        className="h-5 shrink-0 px-5 text-center text-xs text-stone-400"
        aria-live="polite"
      >
        {props.lastSent !== undefined ? (
          <span className="text-emerald-400">
            Photo n°{props.lastSent} au labo ✓
          </span>
        ) : props.offline && props.pending > 0 ? (
          `Hors ligne : ${props.pending} photo${props.pending > 1 ? "s" : ""} gardée${props.pending > 1 ? "s" : ""} sur ton téléphone, envoi au retour du réseau`
        ) : props.offline ? (
          "Hors ligne : tu peux continuer à photographier"
        ) : props.pending > 0 ? (
          `${props.pending} photo${props.pending > 1 ? "s" : ""} en route vers le labo…`
        ) : null}
      </p>

      <footer className="flex shrink-0 items-end justify-between px-8 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => setFlashOn((on) => !on)}
          aria-pressed={flashOn}
          aria-label={flashOn ? "Flash activé" : "Flash désactivé"}
          className={`mb-5 h-14 w-14 rounded-full border-2 text-2xl ${
            flashOn
              ? "border-amber-400 text-amber-300"
              : "border-stone-600 text-stone-600"
          }`}
        >
          ⚡
        </button>
        {/*
          The shot fires when the finger lifts, not on "click": Android drops
          the click after a long press or a slight slide, which left the light
          on with no photo. The button keeps the finger (pointer capture), and
          neither scrolling nor the long-press menu can take it away. A
          keyboard press still goes through click (detail 0).
        */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            prime();
          }}
          onPointerUp={() => void shoot()}
          onPointerCancel={release}
          onClick={(e) => {
            if (e.detail === 0) void shoot();
          }}
          onContextMenu={(e) => e.preventDefault()}
          disabled={!ready}
          aria-label="Prendre la photo"
          className="h-20 w-20 touch-none rounded-full border-[6px] border-stone-950 bg-amber-400 shadow-lg ring-4 ring-amber-400/30 transition [-webkit-touch-callout:none] active:scale-90 disabled:bg-stone-600 disabled:ring-0"
        />
        <WindWheel
          wound={wound}
          sounds={sounds}
          onWound={() => setWound(true)}
        />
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

/** The shots left, in a little window like the film counter (F2). */
const Counter = (props: { remaining: number; size: number }) => (
  <div
    className="flex items-baseline gap-1 rounded-md border-2 border-stone-950 bg-stone-950 px-3 py-1"
    aria-label={`${props.remaining} poses restantes sur ${props.size}`}
  >
    <span className="font-mono text-2xl font-bold tabular-nums text-amber-400">
      {String(props.remaining).padStart(2, "0")}
    </span>
    <span className="text-xs text-stone-500">/{props.size}</span>
  </div>
);

/** Said before the browser's own prompt, so the guest knows to accept (F2). */
const IntroOverlay = (props: { starting: boolean; onStart: () => void }) => (
  <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
    <p className="text-4xl">📷</p>
    <p className="text-stone-300">
      Ton navigateur va te demander la caméra : appuie sur{" "}
      <strong>Autoriser</strong>.
    </p>
    <button
      type="button"
      onClick={props.onStart}
      disabled={props.starting}
      className="rounded-xl bg-amber-400 px-6 py-4 text-lg font-bold text-stone-950 disabled:opacity-40"
    >
      {props.starting ? "…" : "Ouvrir l'appareil"}
    </button>
  </div>
);

const DeniedScreen = (props: { onRetry: () => void }) => (
  <Shell>
    <h1 className="text-2xl font-bold">La caméra est bloquée</h1>
    <p className="mt-3 text-stone-300">
      Flashbak a besoin de ta caméra pour prendre les photos. Pour l'autoriser :
    </p>
    <div className="mt-5 space-y-3 text-left text-sm text-stone-300">
      <p className="rounded-xl bg-stone-900 p-4">
        <strong className="text-stone-100">iPhone (Safari)</strong> : touche{" "}
        <strong>aA</strong> dans la barre d'adresse → Réglages du site web →
        Caméra → <strong>Autoriser</strong>, puis recharge la page.
      </p>
      <p className="rounded-xl bg-stone-900 p-4">
        <strong className="text-stone-100">Android (Chrome)</strong> : touche le
        cadenas ou les réglages à gauche de l'adresse → Autorisations → Caméra →{" "}
        <strong>Autoriser</strong>.
      </p>
    </div>
    <div className="mt-6 flex flex-col gap-3">
      <button
        type="button"
        onClick={props.onRetry}
        className="rounded-xl bg-amber-400 py-4 text-lg font-bold text-stone-950"
      >
        Réessayer
      </button>
      <button
        type="button"
        onClick={() => location.reload()}
        className="text-sm text-stone-400 underline"
      >
        Recharger la page
      </button>
    </div>
  </Shell>
);

const UnavailableScreen = (props: { onRetry: () => void }) => (
  <Shell>
    <h1 className="text-2xl font-bold">Pas de caméra</h1>
    <p className="mt-3 text-stone-300">
      {window.isSecureContext
        ? "La caméra est introuvable ou déjà utilisée. Ferme les autres apps qui filment, puis réessaie."
        : "Ouvre le lien d'invitation en https, la caméra n'est pas disponible autrement."}
    </p>
    <button
      type="button"
      onClick={props.onRetry}
      className="mt-6 w-full rounded-xl bg-amber-400 py-4 text-lg font-bold text-stone-950"
    >
      Réessayer
    </button>
  </Shell>
);
