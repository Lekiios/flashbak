import { type PointerEvent, useRef, useState } from "react";

import { buzz, type CameraSounds } from "../camera/sounds.ts";

/** Pixels of thumb travel per notch, and notches to arm the next shot. */
const NOTCH = 22;
const NOTCHES = 14;

/**
 * The thumb wheel of a disposable camera (F4): swipe it after each shot. Each
 * notch clicks and buzzes; the last one arms the shutter.
 */
export const WindWheel = (props: {
  wound: boolean;
  sounds: CameraSounds;
  onWound: () => void;
}) => {
  const [offset, setOffset] = useState(0);
  const last = useRef<number>(undefined);
  const travel = useRef(0);
  const notches = useRef(0);

  const onDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    last.current = event.clientY;
  };

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    if (last.current === undefined) return;
    const delta = event.clientY - last.current;
    last.current = event.clientY;
    setOffset((value) => value + delta);
    if (props.wound) return;
    travel.current += Math.abs(delta);
    while (travel.current >= NOTCH) {
      travel.current -= NOTCH;
      notches.current += 1;
      if (notches.current >= NOTCHES) {
        notches.current = 0;
        travel.current = 0;
        props.sounds.armed();
        buzz(40);
        props.onWound();
        return;
      }
      props.sounds.tick();
      buzz(6);
    }
  };

  const onUp = () => {
    last.current = undefined;
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        role="slider"
        aria-label="Molette d'avancement"
        aria-valuemin={0}
        aria-valuemax={NOTCHES}
        aria-valuenow={props.wound ? NOTCHES : notches.current}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className={`h-40 w-14 touch-none select-none rounded-xl border-2 ${
          props.wound ? "border-stone-700" : "animate-pulse border-amber-400"
        }`}
        style={{
          backgroundImage:
            "repeating-linear-gradient(180deg, #1c1917 0 6px, #57534e 6px 9px, #292524 9px 14px)",
          backgroundPositionY: `${offset}px`,
        }}
      />
      <span
        className={`text-xs ${props.wound ? "text-stone-600" : "text-amber-300"}`}
      >
        {props.wound ? "Armé" : "Fais tourner ↕"}
      </span>
    </div>
  );
};
