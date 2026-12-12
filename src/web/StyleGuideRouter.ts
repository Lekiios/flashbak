import { $page } from "alepha/react/router";

/**
 * The brand's style guide (D-013) at /styleguide: tokens, type, icons and
 * every component, for whoever restyles a screen. Development only: WebModule
 * registers it under `alepha dev`, and the production build leaves it out.
 */
export class StyleGuideRouter {
  styleguide = $page({
    path: "/styleguide",
    lazy: () => import("./components/StyleGuide.tsx"),
  });
}
