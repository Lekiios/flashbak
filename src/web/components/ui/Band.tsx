import type { ReactNode } from "react";

/**
 * The camera's cerise wrapper band (A), with a striped bottom edge like the
 * printed card of a disposable camera. Text on it is ink.
 */
export const Band = (props: { children: ReactNode; className?: string }) => (
  <div className="shrink-0">
    <div className={`bg-cerise text-ink ${props.className ?? ""}`}>
      {props.children}
    </div>
    <div
      aria-hidden="true"
      className="h-1.5 bg-[repeating-linear-gradient(90deg,var(--color-ink)_0_10px,var(--color-cerise)_10px_20px)]"
    />
  </div>
);

/**
 * The same band stood on its side, down the left edge of the camera held in
 * landscape (D-014): the striped edge on its inner (right) side. A flex row:
 * `className` may switch it off (`hidden landscape-phone:flex`).
 */
export const BandVertical = (props: {
  children: ReactNode;
  className?: string;
}) => (
  <div className={`shrink-0 ${props.className ?? "flex"}`}>
    <div className="flex flex-col items-center bg-cerise text-ink pt-[max(0.75rem,env(safe-area-inset-top))] pr-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))]">
      {props.children}
    </div>
    <div
      aria-hidden="true"
      className="w-1.5 bg-[repeating-linear-gradient(180deg,var(--color-ink)_0_10px,var(--color-cerise)_10px_20px)]"
    />
  </div>
);
