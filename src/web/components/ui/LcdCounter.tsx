/**
 * The shots left, as on the film counter of a disposable camera: orange LCD
 * digits in a black window, `07/15`. Read out as a sentence.
 */
export const LcdCounter = (props: {
  remaining: number;
  size: number;
  /** Digits' size: the camera's header or the ready screen's centre. */
  large?: boolean;
  className?: string;
}) => {
  const digits = String(props.remaining).padStart(2, "0");
  return (
    <div
      role="img"
      aria-label={`${props.remaining} pose${props.remaining > 1 ? "s" : ""} restante${props.remaining > 1 ? "s" : ""} sur ${props.size}`}
      className={`inline-flex items-baseline gap-1 rounded-sm border-2 border-line bg-black leading-none ${
        props.large ? "px-4 py-3" : "px-2.5 py-1.5"
      } ${props.className ?? ""}`}
    >
      <span
        className={`relative font-lcd text-stamp ${props.large ? "text-6xl" : "text-[28px]"}`}
      >
        {/* The unlit segments behind the digits. */}
        <span className="absolute inset-0 opacity-15" aria-hidden="true">
          {"8".repeat(digits.length)}
        </span>
        <span className="relative">{digits}</span>
      </span>
      <span
        className={`font-display font-bold text-muted-night ${props.large ? "text-2xl" : "text-sm"}`}
      >
        /{props.size}
      </span>
    </div>
  );
};
