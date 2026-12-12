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
