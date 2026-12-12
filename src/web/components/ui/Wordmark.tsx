/**
 * The brand mark alone (D-013, B6): a cerise flash bolt in an ink rounded
 * square. It is also the app icon (public/favicon.svg, icon-*.png).
 */
export const Mark = (props: {
  /** Side in px (default 32). */
  size?: number;
  className?: string;
  /** Says "Flashbak" when the mark stands alone. */
  label?: string;
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 48 48"
    width={props.size ?? 32}
    height={props.size ?? 32}
    className={`shrink-0 ${props.className ?? ""}`}
    {...(props.label
      ? { role: "img", "aria-label": props.label }
      : { "aria-hidden": true, focusable: false })}
  >
    <rect width="48" height="48" rx="11" className="fill-ink" />
    <path
      d="M26.8 10 14.2 26.8H24l-2.8 11.2 12.6-16.8H24z"
      className="fill-cerise"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * FLASHBAK in Bricolage condensed 800 caps, with the mark beside it. Its
 * colour is the text colour around it (ink on the cerise band, paper at
 * night); `size` is the font size in px.
 */
export const Wordmark = (props: { size?: number; className?: string }) => {
  const size = props.size ?? 28;
  return (
    <span
      className={`inline-flex items-center gap-[0.25em] font-display leading-none font-extrabold tracking-tight uppercase ${props.className ?? ""}`}
      style={{ fontSize: size }}
    >
      <Mark size={Math.round(size * 1.05)} />
      <span>Flashbak</span>
    </span>
  );
};
