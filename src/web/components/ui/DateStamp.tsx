const two = (n: number) => String(n).padStart(2, "0");

/**
 * The orange date a film camera prints in the corner, `26 12 13  23:41`
 * (year, month, day, then the time). Drawn over the picture on screen only:
 * never burned into a photo (B9).
 */
export const DateStamp = (props: { at: Date | string; className?: string }) => {
  const d = new Date(props.at);
  const text = `${two(d.getFullYear() % 100)} ${two(d.getMonth() + 1)} ${two(d.getDate())}  ${two(d.getHours())}:${two(d.getMinutes())}`;
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none font-lcd text-sm whitespace-pre text-stamp [text-shadow:0_0_6px_rgb(255_138_31/0.55)] ${props.className ?? ""}`}
    >
      {text}
    </span>
  );
};
