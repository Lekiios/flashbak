import type { ButtonHTMLAttributes } from "react";

/** Night: the camera's printed parts (A). Morning: the album's pills (B). */
export type Tone = "night" | "morning";

export interface ButtonStyle {
  /**
   * primary: cerise, the one main action; secondary: outlined; quiet: a
   * link; danger: what cannot be undone (organizer only), filled for the
   * confirming button, outlined where it repeats down a list.
   */
  variant?: "primary" | "secondary" | "quiet" | "danger" | "danger-outline";
  tone?: Tone;
  /** Condensed caps, like a label printed on the camera's wrapper. */
  printed?: boolean;
  /** Smaller text and padding (still a 48 px target). */
  small?: boolean;
  /**
   * Smallest: 40 px drawn, for a corner of the screen (install). The tap
   * area still reaches 48 px through an invisible margin.
   */
  compact?: boolean;
  className?: string;
}

const shapes: Record<Tone, string> = {
  night: "rounded-md border-2",
  morning: "rounded-full border-2",
};

const variants: Record<Tone, Record<string, string>> = {
  night: {
    primary: "border-cerise bg-cerise text-ink",
    secondary: "border-line bg-body text-paper",
    quiet: "border-transparent text-muted-night underline underline-offset-4",
    danger: "border-danger bg-danger text-white",
    "danger-outline": "border-danger bg-transparent text-paper",
  },
  morning: {
    primary: "border-cerise bg-cerise text-ink",
    secondary: "border-ink bg-transparent text-ink",
    quiet: "border-transparent text-muted-paper underline underline-offset-4",
    danger: "border-danger bg-danger text-white",
    "danger-outline": "border-danger bg-transparent text-ink",
  },
};

/**
 * The classes of a brand button, for a `<button>` or a link that looks like
 * one (a download). Text on cerise is always ink (D-013). Every one is a
 * 48 px target; the press answers within 100 ms.
 */
export const buttonClass = (style: ButtonStyle = {}) => {
  const tone = style.tone ?? "night";
  const variant = style.variant ?? "primary";
  return [
    "inline-flex items-center justify-center gap-2 text-center transition-transform duration-100 select-none active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40",
    "focus-visible:outline-2 focus-visible:outline-offset-2",
    tone === "night"
      ? "focus-visible:outline-cerise"
      : "focus-visible:outline-ink",
    shapes[tone],
    variants[tone][variant],
    style.printed
      ? "font-display font-bold tracking-[0.08em] uppercase"
      : "font-text font-bold",
    style.compact
      ? "relative min-h-10 px-2.5 py-1 text-xs after:absolute after:-inset-1 after:content-['']"
      : style.small
        ? "min-h-12 px-4 py-2 text-sm"
        : "min-h-12 px-6 py-3 text-lg",
    style.className ?? "",
  ].join(" ");
};

export const Button = ({
  variant,
  tone,
  printed,
  small,
  compact,
  className,
  type,
  ...rest
}: ButtonStyle & ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    type={type ?? "button"}
    className={buttonClass({
      variant,
      tone,
      printed,
      small,
      compact,
      className,
    })}
    {...rest}
  />
);
