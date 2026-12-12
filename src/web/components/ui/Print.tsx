import type { ReactNode } from "react";

/**
 * A developed print (B): the photo in a white frame with a thick bottom, a
 * 4 px radius and a soft shadow. The caption (the photographer's name and
 * the time, handwritten) sits in the thick bottom. `thin` is the album
 * grid's light frame.
 */
export const Print = (props: {
  children: ReactNode;
  caption?: ReactNode;
  thin?: boolean;
  className?: string;
}) => (
  <figure
    className={`m-0 flex flex-col rounded bg-print shadow-[0_6px_16px_rgb(60_40_20/0.16),0_1px_2px_rgb(60_40_20/0.2)] ${
      props.thin ? "p-[3px] pb-[9px]" : "px-[10px] pt-[10px]"
    } ${props.className ?? ""}`}
  >
    <div className="relative min-h-0 flex-1 overflow-hidden bg-ink">
      {props.children}
    </div>
    {!props.thin && (
      <figcaption className="flex min-h-16 items-center justify-between gap-3 px-1 font-hand text-ink">
        {props.caption}
      </figcaption>
    )}
  </figure>
);
