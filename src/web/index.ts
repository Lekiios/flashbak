import { $module } from "alepha";

import { AppRouter } from "./AppRouter.ts";
import { InstallPrompt } from "./InstallPrompt.ts";

export const WebModule = $module({
  name: "flashbak.web",
  services: [AppRouter, InstallPrompt],
});
