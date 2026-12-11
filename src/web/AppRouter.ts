import { $head } from "alepha/react/head";
import { $serviceWorker } from "alepha/react/offline";
import { $page } from "alepha/react/router";

export class AppRouter {
  // French UI, never indexed: the event is private (spec, Privacy).
  head = $head({
    title: "Flashbak",
    htmlAttributes: { lang: "fr" },
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { name: "theme-color", content: "#0c0a09" },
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
