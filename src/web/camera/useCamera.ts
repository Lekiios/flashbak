import { useCallback, useEffect, useRef, useState } from "react";

export type CameraStatus =
  /** Not asked yet: the screen explains before the browser prompt (F2). */
  | "idle"
  | "starting"
  | "live"
  /** Permission refused: the screen explains how to allow it again. */
  | "denied"
  /** No camera, camera busy, or no HTTPS. */
  | "unavailable";

/** The rear camera, sized for the ~2048 px full photo (D-004). */
const constraints: MediaStreamConstraints = {
  audio: false,
  video: {
    facingMode: { ideal: "environment" },
    width: { ideal: 2048 },
    height: { ideal: 1536 },
  },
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
    for (const track of streamRef.current?.getTracks() ?? []) track.stop();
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
      const stream = useFake()
        ? fakeStream()
        : await navigator.mediaDevices.getUserMedia(constraints);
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
