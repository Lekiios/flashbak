/**
 * The big shutter button (F2): cerise in a black ring, like the camera's
 * moulded button (D-013).
 *
 * The shot fires when the finger lifts, not on "click": Android drops the
 * click after a long press or a slight slide, which left the light on with
 * no photo. The button keeps the finger (pointer capture), and neither
 * scrolling nor the long-press menu can take it away. A keyboard press still
 * goes through click (detail 0).
 */
export const Shutter = (props: {
  disabled: boolean;
  /** The finger touches it: the light comes on before the shot. */
  onPrime: () => void;
  /** The finger lifts (or a keyboard press): take the photo. */
  onShoot: () => void;
  /** The system took the touch away: no shot, light off. */
  onRelease: () => void;
}) => (
  <button
    type="button"
    onPointerDown={(e) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      props.onPrime();
    }}
    onPointerUp={props.onShoot}
    onPointerCancel={props.onRelease}
    onClick={(e) => {
      if (e.detail === 0) props.onShoot();
    }}
    onContextMenu={(e) => e.preventDefault()}
    disabled={props.disabled}
    aria-label="Prendre la photo"
    className="h-[92px] w-[92px] shrink-0 touch-none rounded-full border-[7px] border-black bg-cerise shadow-[0_0_0_4px_var(--color-cerise)] transition-transform duration-100 [-webkit-touch-callout:none] focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-paper active:scale-90 disabled:bg-line disabled:shadow-[0_0_0_4px_var(--color-line)]"
  />
);
