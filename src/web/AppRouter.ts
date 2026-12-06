import { $page } from "alepha/react/router";

export class AppRouter {
  home = $page({
    path: "/",
    lazy: () => import("./components/Home.tsx"),
  });
}
