import { $module } from "alepha";
import { AlephaApiFiles } from "alepha/api/files";

import { AdminController } from "./controllers/AdminController.ts";
import { GuestController } from "./controllers/GuestController.ts";
import { SpikeController } from "./controllers/SpikeController.ts";
import { SpikeZipController } from "./controllers/SpikeZipController.ts";

export const ApiModule = $module({
  name: "flashbak.api",
  services: [
    GuestController,
    AdminController,
    SpikeController,
    SpikeZipController,
  ],
  imports: [AlephaApiFiles],
});
