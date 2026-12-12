import type { ReactNode } from "react";

import type { Tone } from "./Button.tsx";

/** An informational box: the privacy note, a pending upload, a hint. */
export const Notice = (props: {
  tone?: Tone;
  /** An icon before the text. */
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}) => (
  <div
    className={`flex gap-3 rounded-md p-4 text-left text-sm leading-relaxed ${
      props.tone === "morning"
        ? "border-2 border-ink/10 bg-print text-muted-paper"
        : "border-2 border-line bg-body text-muted-night"
    } ${props.className ?? ""}`}
  >
    {props.icon && (
      <span
        className={`mt-0.5 ${props.tone === "morning" ? "text-ink" : "text-paper"}`}
      >
        {props.icon}
      </span>
    )}
    <div className="min-w-0 flex-1">{props.children}</div>
  </div>
);
