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

/** The two JPEGs the server stores as they are (D-004). */
export const encode = async (frame: HTMLCanvasElement): Promise<Encoded> => {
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
