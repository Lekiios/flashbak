import type { InputHTMLAttributes, ReactNode } from "react";

/**
 * The classes of a night input: on `body`, a `line` border, a cerise focus
 * ring. For an input laid out by hand (with a button beside it).
 */
export const inputClass = (className = "") =>
  `min-h-12 w-full rounded-md border-2 border-line bg-body px-4 py-3 font-text text-lg text-paper outline-none placeholder:text-muted-night/70 focus-visible:border-cerise focus-visible:ring-2 focus-visible:ring-cerise/40 ${className}`;

/** A label above its input, at night (D-013). */
export const Field = ({
  label,
  hint,
  id,
  className,
  ...input
}: {
  label: ReactNode;
  /** After the label, quieter: "(facultatif, …)". */
  hint?: ReactNode;
  id: string;
} & InputHTMLAttributes<HTMLInputElement>) => (
  <div className={`flex flex-col gap-2 text-left ${className ?? ""}`}>
    <label htmlFor={id} className="text-sm text-muted-night">
      {label}
      {hint && <span className="text-muted-night/80"> {hint}</span>}
    </label>
    <input id={id} className={inputClass()} {...input} />
  </div>
);
