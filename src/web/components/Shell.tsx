import type { ReactNode } from "react";

import { InstallButton } from "./InstallButton.tsx";

/**
 * Dark full-screen frame shared by every guest screen. Pinned to the window
 * (fixed, inset 0) rather than sized with 100dvh: the installed app measures
 * dvh too tall after a reload, and the page scrolled. Longer content scrolls
 * inside the frame.
 */
export const Shell = (props: { children: ReactNode; install?: boolean }) => (
  <main className="fixed inset-0 overflow-y-auto overscroll-contain bg-stone-950 text-center text-stone-100">
    {props.install !== false && (
      <InstallButton className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4" />
    )}
    <div className="flex min-h-full flex-col items-center justify-center px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-sm">{props.children}</div>
    </div>
  </main>
);
