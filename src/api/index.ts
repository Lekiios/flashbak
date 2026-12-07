import { $module } from "alepha";
import { AlephaApiFiles } from "alepha/api/files";

import { AdminController } from "./controllers/AdminController.ts";
import { AlbumController } from "./controllers/AlbumController.ts";
import { GuestController } from "./controllers/GuestController.ts";
import { AlbumMailService } from "./services/AlbumMailService.ts";
import { RetentionService } from "./services/RetentionService.ts";

export const ApiModule = $module({
  name: "flashbak.api",
  services: [
    GuestController,
    AdminController,
    AlbumController,
    RetentionService,
    AlbumMailService,
  ],
  imports: [AlephaApiFiles],
});
