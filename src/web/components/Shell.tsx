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
 * page scrolled. Longer content scrolls inside the frame. Sideways
 * (D-014): still one column, a little wider, with less space above and below.
 */
export const Shell = (props: {
  children: ReactNode;
  install?: boolean;
  /**
   * The install button with its word upright at any width (the screens
   * before and after the party, where there is room). Sideways, only once
   * the column leaves it the margin.
   */
  installLabel?: boolean;
  variant?: keyof typeof variants;
}) => (
  <main
    className={`@container fixed inset-0 overflow-y-auto overscroll-contain text-center font-text ${variants[props.variant ?? "night"]}`}
  >
    {props.install !== false && (
      // In the corner through a wrapper: the compact button is itself
      // `relative`, for its 48 px tap area.
      <div className="absolute top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] z-10 landscape-phone:top-[max(0.75rem,env(safe-area-inset-top))]">
        {/* The word upright with installLabel, otherwise only once the
            column leaves it room in the margin. */}
        <InstallButton
          labelClass={
            props.installLabel
              ? "landscape-phone:hidden landscape-phone:@min-[720px]:inline"
              : "hidden @min-[720px]:inline"
          }
        />
      </div>
    )}
    {/* Upright, the top padding clears the install button, should the
        content be tall enough to reach it. */}
    <div
      className={`flex min-h-full flex-col items-center justify-center px-6 ${props.install !== false ? "pt-[max(4rem,calc(env(safe-area-inset-top)+3rem))]" : "pt-[max(2.5rem,env(safe-area-inset-top))]"} pb-[max(2.5rem,env(safe-area-inset-bottom))] landscape-phone:pt-[max(1rem,env(safe-area-inset-top))] landscape-phone:pr-[max(1.5rem,env(safe-area-inset-right))] landscape-phone:pb-[max(1rem,env(safe-area-inset-bottom))] landscape-phone:pl-[max(1.5rem,env(safe-area-inset-left))]`}
    >
      <div className="w-full max-w-sm landscape-phone:max-w-md">
        {props.children}
      </div>
    </div>
  </main>
);
