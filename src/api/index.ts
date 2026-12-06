import { $module } from "alepha";
import { AlephaApiFiles } from "alepha/api/files";

import { AdminController } from "./controllers/AdminController.ts";
import { GuestController } from "./controllers/GuestController.ts";

export const ApiModule = $module({
  name: "flashbak.api",
  services: [GuestController, AdminController],
  imports: [AlephaApiFiles],
});
