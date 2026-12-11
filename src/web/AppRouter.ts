import { $head } from "alepha/react/head";
import { $serviceWorker } from "alepha/react/offline";
import { $page } from "alepha/react/router";
import { $manifest } from "alepha/react/sitemap";

export class AppRouter {
  // French UI, never indexed: the event is private (spec, Privacy).
  head = $head({
    title: "Flashbak",
    htmlAttributes: { lang: "fr" },
    // Edge to edge: the installed iPhone app draws under its translucent
    // status bar, so the screens pad with env(safe-area-inset-*) themselves.
    // Without it, the page started under the bar and came out taller than
    // the screen (it scrolled).
    viewport: "width=device-width, initial-scale=1, viewport-fit=cover",
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { name: "theme-color", content: "#0c0a09" },
      // iPhone: opened from the home screen, full screen, with its name.
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "Flashbak" },
      {
        name: "apple-mobile-web-app-status-bar-style",
        content: "black-translucent",
      },
    ],
    link: [{ rel: "apple-touch-icon", href: "/apple-touch-icon.png" }],
  });

  /**
   * Installable on the home screen, offered by InstallButton at any time
   * (D-007, revised).
   */
  manifest = $manifest({
    id: "/",
    name: "Flashbak",
    shortName: "Flashbak",
    description: "L'appareil photo jetable de la soirée.",
    lang: "fr",
    display: "standalone",
    orientation: "portrait",
    startUrl: "/",
    themeColor: "#0c0a09",
    backgroundColor: "#0c0a09",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  });

  /**
   * The page reopens with no network after a first visit (Q18). The worker is
   * Alepha's; public/sync-worker.js adds Background Sync for waiting shots.
   */
  offline = $serviceWorker({ importScripts: ["/sync-worker.js"] });

  home = $page({
    path: "/",
    lazy: () => import("./components/Guest.tsx"),
  });

  /** The zip link the organizer shares (/zip#k=…, Q27). */
  zip = $page({
    path: "/zip",
    lazy: () => import("./components/ZipPage.tsx"),
  });

  /** The organizer console, opened by the secret link (E4, D-006). */
  orga = $page({
    path: "/orga",
    lazy: () => import("./orga/Organizer.tsx"),
  });
}
