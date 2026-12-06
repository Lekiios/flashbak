import { Alepha, run } from "alepha";
import { AlephaEmailSmtp } from "alepha/email/smtp";
import { helmetOptions } from "alepha/server";

import { ApiModule } from "./api/index.ts";
import { WebModule } from "./web/index.ts";

const alepha = Alepha.create();

// A strict Content Security Policy: no inline script the framework did not
// hash or nonce, no third-party host it was not told about. Allow a host with
// alepha.inject(ServerHelmetProvider).addCspSource("script-src", "https://...").
alepha.store.mut(helmetOptions, (old) => ({
  ...old,
  contentSecurityPolicy: {},
}));

// Real mail through SMTP (Gmail) when configured; otherwise Alepha's local
// provider writes .eml.json files, which is what we want in development.
if (alepha.env.EMAIL_HOST) {
  alepha.with(AlephaEmailSmtp);
}

alepha.with(ApiModule);
alepha.with(WebModule);

run(alepha);
