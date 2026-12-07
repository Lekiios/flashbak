/** Longest side of the photo kept for the organizer (D-004). */
export const FULL_SIDE = 2048;
/** Longest side of the album copy (D-004, F5). */
export const ALBUM_SIDE = 1024;

export interface Encoded {
  full: Blob;
  album: Blob;
}

/** Scales a frame down so its longest side fits `max`, never up. */
export const fitWithin = (width: number, height: number, max: number) => {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
};

const canvasOf = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("JPEG encoding failed")),
      "image/jpeg",
      quality,
    );
  });

/**
 * Takes the frame now: one synchronous draw, so the shutter feels instant.
 * The slow part, JPEG encoding, comes after in `encode`.
 */
export const grabFrame = (video: HTMLVideoElement): HTMLCanvasElement => {
  const size = fitWithin(video.videoWidth, video.videoHeight, FULL_SIDE);
  const frame = canvasOf(size.width, size.height);
  frame.getContext("2d")?.drawImage(video, 0, 0, size.width, size.height);
  return frame;
};

/** Average brightness of RGBA pixels, 0 (black) to 1 (white). */
export const meanLuma = (rgba: Uint8ClampedArray): number => {
  let sum = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    sum += 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
  }
  return rgba.length ? sum / (rgba.length / 4) / 255 : 0;
};

/** Brightness a dark photo is lifted towards. */
export const LIFT_TARGET = 0.42;
/** Strongest lift: beyond it the noise of a dark sensor shows too much. */
export const LIFT_MIN_GAMMA = 0.5;
/**
 * Below this a frame is close to black: lifting it only turns the sensor's
 * noise into a grey-blue fog (seen on a phone, Q33). It stays dark.
 */
export const LIFT_FLOOR = 0.05;

/**
 * The gamma that brings a dark photo's average up to LIFT_TARGET; 1 (no
 * change) for a photo bright enough. A gamma lifts the shadows and keeps the
 * highlights, unlike a plain gain that would burn them.
 */
export const liftGamma = (mean: number): number => {
  if (mean >= LIFT_TARGET || mean < LIFT_FLOOR) return 1;
  const gamma = Math.log(LIFT_TARGET) / Math.log(Math.max(mean, 0.01));
  return Math.min(1, Math.max(LIFT_MIN_GAMMA, gamma));
};

/** out = in^gamma, for every 8-bit value. */
export const gammaTable = (gamma: number): Uint8ClampedArray => {
  const table = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v += 1) {
    table[v] = Math.round(255 * (v / 255) ** gamma);
  }
  return table;
};

/** Timings of the wait for the camera to adapt to the phone's light. */
export const EXPOSURE = {
  minMs: 150,
  maxMs: 1_200,
  /** A viewfinder this bright already: the light changes little, no wait. */
  brightRoom: 0.3,
  /** How much brighter than before the light the picture must get. */
  rise: 0.06,
  /** Two readings this close: the exposure stopped moving. */
  steady: 0.02,
};

/**
 * Whether the frame can be taken, `elapsedMs` after the light came on.
 * Steady alone is not enough: right after the light comes on the camera
 * still sends a few dark frames, steady too. The picture must first have
 * brightened clearly from `baseline`, the brightness just before the light.
 */
export const exposureReady = (r: {
  baseline: number;
  previous: number;
  current: number;
  elapsedMs: number;
}): boolean => {
  if (r.elapsedMs >= EXPOSURE.maxMs) return true;
  if (r.elapsedMs < EXPOSURE.minMs) return false;
  if (r.baseline >= EXPOSURE.brightRoom) return true;
  return (
    r.current >= r.baseline + EXPOSURE.rise &&
    Math.abs(r.current - r.previous) < EXPOSURE.steady
  );
};

/** Brightness of what a video or canvas shows, from a tiny copy of it. */
export const brightness = (source: CanvasImageSource): number => {
  const probe = canvasOf(32, 24);
  const context = probe.getContext("2d", { willReadFrequently: true });
  if (!context) return 1;
  context.drawImage(source, 0, 0, 32, 24);
  return meanLuma(context.getImageData(0, 0, 32, 24).data);
};

/** Lifts a dark frame in place (Q33): party rooms are dim, torches weak. */
const lift = (frame: HTMLCanvasElement) => {
  const gamma = liftGamma(brightness(frame));
  if (gamma === 1) return;
  const context = frame.getContext("2d");
  if (!context) return;
  const image = context.getImageData(0, 0, frame.width, frame.height);
  const table = gammaTable(gamma);
  const px = image.data;
  for (let i = 0; i < px.length; i += 4) {
    px[i] = table[px[i]];
    px[i + 1] = table[px[i + 1]];
    px[i + 2] = table[px[i + 2]];
  }
  context.putImageData(image, 0, 0);
};

/** The two JPEGs the server stores as they are (D-004). */
export const encode = async (frame: HTMLCanvasElement): Promise<Encoded> => {
  lift(frame);
  const full = await toJpeg(frame, 0.8);
  const size = fitWithin(frame.width, frame.height, ALBUM_SIDE);
  const small = canvasOf(size.width, size.height);
  const context = small.getContext("2d");
  if (context) {
    context.imageSmoothingQuality = "high";
    context.drawImage(frame, 0, 0, size.width, size.height);
  }
  const album = await toJpeg(small, 0.78);
  return { full, album };
};
