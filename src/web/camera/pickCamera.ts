/** What the browser tells about a camera once the guest has allowed it. */
export interface CameraInfo {
  deviceId: string;
  label: string;
}

/** Front cameras, in the labels browsers use (English and French iOS). */
const FRONT = /front|avant/i;

/** Rear cameras: Android Chrome says "facing back", iOS "Back"/"arrière". */
const BACK = /back|rear|arri[eè]re|environment/i;

/**
 * Lenses that are not the main one: ultra-wide, telephoto, macro, depth, and
 * the iPhone's virtual dual/triple cameras, which jump to the ultra-wide
 * up close.
 */
const NOT_MAIN =
  /ultra|wide|grand[- ]?angle|tele|t[ée]l[ée]objectif|macro|depth|profondeur|dual|double|triple|infra/i;

/** Android numbers its cameras "camera2 0, facing back": 0 is the main one. */
const androidIndex = (label: string) => {
  const match = /camera2?\s*(\d+)/i.exec(label);
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
};

/**
 * The phone's main rear camera, or undefined when the labels don't say
 * (then the browser's own choice stays). Pure, so it can be tested on the
 * labels real phones report.
 */
export const pickMainCamera = (
  cameras: CameraInfo[],
): CameraInfo | undefined => {
  const rear = cameras.filter(
    (c) => c.label && BACK.test(c.label) && !FRONT.test(c.label),
  );
  const main = rear.filter((c) => !NOT_MAIN.test(c.label));
  return main.sort((a, b) => androidIndex(a.label) - androidIndex(b.label))[0];
};
