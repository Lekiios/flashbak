import { $module } from "alepha";

import { AppRouter } from "./AppRouter.ts";
import { InstallPrompt } from "./InstallPrompt.ts";
import { StyleGuideRouter } from "./StyleGuideRouter.ts";

/** Vite's flag, fixed at build time: true under `alepha dev` only. */
const DEV = (import.meta as { env?: { DEV?: boolean } }).env?.DEV === true;

export const WebModule = $module({
  name: "flashbak.web",
  services: [AppRouter, InstallPrompt, ...(DEV ? [StyleGuideRouter] : [])],
});
