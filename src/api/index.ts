import { $module } from "alepha";
import { AlephaApiFiles } from "alepha/api/files";

import { SpikeController } from "./controllers/SpikeController.ts";
import { SpikeZipController } from "./controllers/SpikeZipController.ts";

export const ApiModule = $module({
  name: "flashbak.api",
  services: [SpikeController, SpikeZipController],
  imports: [AlephaApiFiles],
});
