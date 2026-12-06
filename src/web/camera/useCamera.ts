import { useCallback, useEffect, useRef, useState } from "react";

import { pickMainCamera } from "./pickCamera.ts";

export type CameraStatus =
  /** Not asked yet: the screen explains before the browser prompt (F2). */
  | "idle"
  | "starting"
  | "live"
  /** Permission refused: the screen explains how to allow it again. */
  | "denied"
  /** No camera, camera busy, or no HTTPS. */
  | "unavailable";

/** Sized for the ~2048 px full photo (D-004). */
const size = { width: { ideal: 2048 }, height: { ideal: 1536 } };

/** Any rear camera: the browser picks, sometimes the ultra-wide. */
const anyRear: MediaStreamConstraints = {
  audio: false,
  video: { facingMode: { ideal: "environment" }, ...size },
};

const exactly = (deviceId: string): MediaStreamConstraints => ({
  audio: false,
  video: { deviceId: { exact: deviceId }, ...size },
});

/** The main rear camera found on an earlier visit, so it opens straight away. */
const SAVED = "flashbak.camera";

const saved = () => {
  try {
    return localStorage.getItem(SAVED) ?? undefined;
  } catch {
    return undefined;
  }
};

const save = (deviceId?: string) => {
  try {
    if (deviceId) localStorage.setItem(SAVED, deviceId);
    else localStorage.removeItem(SAVED);
  } catch {
    // Private mode: the camera is just picked again next time.
  }
};

const stopAll = (stream: MediaStream) => {
  for (const track of stream.getTracks()) track.stop();
};

/**
 * Opens the main rear camera, not the ultra-wide or telephoto some phones
 * hand out for "environment". Camera names are only readable once the guest
 * has allowed the camera, so the first visit opens any rear camera, reads
 * the list, and switches if the browser picked another lens.
 */
const openMainCamera = async (): Promise<MediaStream> => {
  const media = navigator.mediaDevices;
  const known = saved();
  if (known) {
    try {
      return await media.getUserMedia(exactly(known));
    } catch (error) {
      if ((error as { name?: string }).name === "NotAllowedError") throw error;
      save(undefined); // That camera is gone: pick again.
    }
  }

  const stream = await media.getUserMedia(anyRear);
  const current = stream.getVideoTracks()[0]?.getSettings().deviceId;
  const cameras = (await media.enumerateDevices()).filter(
    (d) => d.kind === "videoinput",
  );
  const main = pickMainCamera(cameras);
  if (!main) return stream;
  save(main.deviceId);
  if (main.deviceId === current) return stream;

  // Some phones cannot open two cameras at once: release the first.
  stopAll(stream);
  try {
    return await media.getUserMedia(exactly(main.deviceId));
  } catch {
    save(undefined);
    return await media.getUserMedia(anyRear);
  }
};

/** A moving test pattern, for development in a browser without a camera. */
const fakeStream = (): MediaStream => {
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 2048;
  const context = canvas.getContext("2d");
  const draw = (time: number) => {
    if (!context) return;
    const hue = (time / 40) % 360;
    context.fillStyle = `hsl(${hue} 60% 45%)`;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "white";
    context.font = "bold 160px sans-serif";
    context.fillText(new Date().toLocaleTimeString("fr-FR"), 160, 1024);
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  return canvas.captureStream(30);
};

/** `?fakecam` on localhost only: never reachable on the party's address. */
const useFake = () =>
  location.hostname === "localhost" &&
  new URLSearchParams(location.search).has("fakecam");

/**
 * The page's own camera (F2): asks for the rear camera, keeps the stream on
 * the video element, stops it when the page is hidden to save the battery,
 * and starts it again when the guest comes back.
 */
export const useCamera = () => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream>(undefined);
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [torch, setTorchSupported] = useState(false);

  /** Shows the stream on the video element, whenever either one arrives. */
  const show = useCallback((video: HTMLVideoElement | null) => {
    videoRef.current = video;
    const stream = streamRef.current;
    if (video && stream && video.srcObject !== stream) {
      video.srcObject = stream;
      void video.play().catch(() => undefined);
    }
  }, []);

  const stop = useCallback(() => {
    if (streamRef.current) stopAll(streamRef.current);
    streamRef.current = undefined;
  }, []);

  const start = useCallback(async () => {
    if (streamRef.current) return;
    if (!useFake() && !navigator.mediaDevices?.getUserMedia) {
      setStatus("unavailable");
      return;
    }
    setStatus("starting");
    try {
      const stream = useFake() ? fakeStream() : await openMainCamera();
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      const capabilities = track?.getCapabilities?.() as
        | { torch?: boolean }
        | undefined;
      setTorchSupported(Boolean(capabilities?.torch));
      show(videoRef.current);
      setStatus("live");
    } catch (error) {
      const name = (error as { name?: string }).name;
      setStatus(
        name === "NotAllowedError" || name === "SecurityError"
          ? "denied"
          : "unavailable",
      );
    }
  }, [show]);

  /** The phone's light, where the browser allows it (Android Chrome). */
  const setTorch = useCallback(async (on: boolean) => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    await track
      .applyConstraints({
        advanced: [{ torch: on } as MediaTrackConstraintSet],
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        if (streamRef.current) {
          stop();
          setStatus("idle");
          wasLive.current = true;
        }
      } else if (wasLive.current) {
        wasLive.current = false;
        void start();
      }
    };
    const wasLive = { current: false };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stop();
    };
  }, [start, stop]);

  return { videoRef, show, status, start, torch, setTorch };
};

/** Whether the browser already has the guest's yes, so no prompt will show. */
export const cameraAlreadyAllowed = async (): Promise<boolean> => {
  try {
    const result = await navigator.permissions.query({
      name: "camera" as PermissionName,
    });
    return result.state === "granted";
  } catch {
    return false; // Firefox and older Safari cannot tell.
  }
};
