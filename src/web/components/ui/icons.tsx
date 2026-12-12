import type { ReactNode } from "react";

/**
 * Flashbak's own icons (D-013): 24 px grid, 2 px stroke, round caps and
 * joins, drawn in `currentColor`. Hidden from screen readers unless given a
 * `label`, for an icon that is the only content of its control.
 */
export interface IconProps {
  /** Rendered size in px (default 24). */
  size?: number;
  className?: string;
  /** Says what the icon means when nothing else does. */
  label?: string;
}

const Icon = (props: IconProps & { children: ReactNode }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    width={props.size ?? 24}
    height={props.size ?? 24}
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`shrink-0 ${props.className ?? ""}`}
    {...(props.label
      ? { role: "img", "aria-label": props.label }
      : { "aria-hidden": true, focusable: false })}
  >
    {props.children}
  </svg>
);

/** The flash bolt, filled: the brand mark's shape. */
export const FlashIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M14 2 5 14h7l-2 8 9-12h-7l2-8z" fill="currentColor" />
  </Icon>
);

/** The thumb wheel, winding up and down. */
export const WindIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x="8" y="6" width="8" height="12" rx="2" />
    <path d="M10 9.5h4M10 12h4M10 14.5h4M10 4l2-2 2 2M10 20l2 2 2-2" />
  </Icon>
);

/** A strip of film: the party's photo count. */
export const FilmIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x="3" y="4" width="18" height="16" rx="1" />
    <path d="M7 4v16M17 4v16M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4" />
  </Icon>
);

export const DownloadIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
  </Icon>
);

/** Copy or share a link. */
export const CopyIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </Icon>
);

export const ChevronLeftIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M15 5l-7 7 7 7" />
  </Icon>
);

export const ChevronRightIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M9 5l7 7-7 7" />
  </Icon>
);

export const CloseIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Icon>
);

export const CheckIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4 12.5l5 5L20 6.5" />
  </Icon>
);

/** Hidden from the album (organizer moderation). */
export const EyeOffIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M10.6 5.1A9.8 9.8 0 0 1 12 5c5 0 8.5 4.2 9.5 7a12.6 12.6 0 0 1-2.4 3.6M6.6 6.6C4.6 8 3.1 10 2.5 12c1 2.8 4.5 7 9.5 7 1.9 0 3.6-.6 5-1.5" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
  </Icon>
);

/** Put Flashbak on the home screen: a phone with an arrow coming in. */
export const InstallIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x="6" y="2" width="12" height="20" rx="2" />
    <path d="M12 7v7M9 11l3 3 3-3M11 18h2" />
  </Icon>
);

export const CameraIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M3 8a2 2 0 0 1 2-2h2.5l1.5-2h6l1.5 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    <circle cx="12" cy="13" r="4" />
  </Icon>
);

/** The birthday person, who gets a longer roll. */
export const CakeIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4 21V13a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8M2 21h20" />
    <path d="M4 16c1.3 1.3 2.7 1.3 4 0s2.7-1.3 4 0 2.7 1.3 4 0 2.7-1.3 4 0" />
    <path d="M12 11V7M12 2.5c.8.9 1.2 1.6 1.2 2.2a1.2 1.2 0 0 1-2.4 0c0-.6.4-1.3 1.2-2.2z" />
  </Icon>
);

/** Block a device. */
export const BlockIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M5.6 5.6l12.8 12.8" />
  </Icon>
);
