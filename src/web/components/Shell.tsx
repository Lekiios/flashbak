import type { ReactNode } from "react";

/** Dark full-screen frame shared by every guest screen. */
export const Shell = (props: { children: ReactNode }) => (
  <main className="flex min-h-dvh flex-col items-center justify-center bg-stone-950 px-6 py-10 text-center text-stone-100">
    <div className="w-full max-w-sm">{props.children}</div>
  </main>
);
