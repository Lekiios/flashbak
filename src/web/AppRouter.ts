import { $head } from "alepha/react/head";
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
