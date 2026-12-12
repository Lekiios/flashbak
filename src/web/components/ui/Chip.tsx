import type { ReactNode } from "react";

/** A photographer filter in the album: ink, and cerise once selected. */
export const Chip = (props: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={props.onClick}
    aria-pressed={props.active}
    className={`inline-flex min-h-12 shrink-0 items-center rounded-full px-4 font-text text-sm font-bold whitespace-nowrap transition-transform duration-100 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
      props.active ? "bg-cerise text-ink" : "bg-ink text-paper"
    }`}
  >
    {props.children}
  </button>
);
