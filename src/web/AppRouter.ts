import { $head } from "alepha/react/head";
import { $serviceWorker } from "alepha/react/offline";
import { $page } from "alepha/react/router";
import { $manifest } from "alepha/react/sitemap";

export class AppRouter {
  // French UI, never indexed: the event is private (spec, Privacy).
  head = $head({
    title: "Flashbak",
    // The link preview (D-013): a shared invitation shows the wordmark, the
    // cerise band and the tagline. og:title comes from the title; the image
    // is made absolute against the site's origin by the framework.
    description: "L'appareil photo jetable de la soirée.",
    image: "/og-image.png",
    imageWidth: 1200,
    imageHeight: 630,
    imageAlt: "Flashbak, l'appareil photo jetable de la soirée",
    twitter: { card: "summary_large_image" },
    htmlAttributes: { lang: "fr" },
    // Edge to edge: the installed iPhone app draws under its translucent
    // status bar, so the screens pad with env(safe-area-inset-*) themselves.
    // Without it, the page started under the bar and came out taller than
    // the screen (it scrolled).
    viewport: "width=device-width, initial-scale=1, viewport-fit=cover",
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { name: "theme-color", content: "#15120f" },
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
   * (D-007, revised). No orientation: the app turns with the phone (D-014).
   */
  manifest = $manifest({
    id: "/",
    name: "Flashbak",
    shortName: "Flashbak",
    description: "L'appareil photo jetable de la soirée.",
    lang: "fr",
    display: "standalone",
    startUrl: "/",
    themeColor: "#15120f",
    backgroundColor: "#15120f",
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
