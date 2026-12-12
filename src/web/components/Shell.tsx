import type { ReactNode } from "react";

import { InstallButton } from "./InstallButton.tsx";

const variants = {
  /** The party (A): ink and grain, paper-coloured text. */
  night: "bg-grain-ink text-paper",
  /** The next day (B): paper and grain, ink text. */
  morning: "bg-grain-paper text-ink",
};

/**
 * Full-screen frame shared by the guest screens, at night or in the morning
 * (D-013). Pinned to the window (fixed, inset 0) rather than sized with
 * 100dvh: the installed app measures dvh too tall after a reload, and the
 * page scrolled. Longer content scrolls inside the frame.
 */
export const Shell = (props: {
  children: ReactNode;
  install?: boolean;
  variant?: keyof typeof variants;
}) => (
  <main
    className={`fixed inset-0 overflow-y-auto overscroll-contain text-center font-text ${variants[props.variant ?? "night"]}`}
  >
    {props.install !== false && (
      <InstallButton className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4" />
    )}
    <div className="flex min-h-full flex-col items-center justify-center px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-sm">{props.children}</div>
    </div>
  </main>
);
