import { defineConfig } from "alepha/cli/config";
import { bay, infra } from "alepha/cli/infra";

export default defineConfig({
  build: {
    preload: {
      // The style guide page is registered under `alepha dev` only
      // (src/web/index.ts): the production build has no chunk for it.
      allowUnresolved: ["src/web/components/StyleGuide.tsx"],
    },
  },
  plugins: [
    infra({
      environments: {
        // Raspberry Pi 3 at home running Bay, reached over SSH through the
        // `flashbak-pi` alias in ~/.ssh/config (HostName = the Pi's LAN IP).
        production: bay({
          host: "flashbak-pi",
          socket: "/run/bay/control.sock",
          domain: "elsl-server.freeboxos.fr",
        }),
      },
      // Keys pushed to the host with each deploy, read from .env.production.
      // Listed explicitly because the SMTP module is only registered when
      // EMAIL_HOST is set, so the build manifest might not declare them.
      secrets: {
        keys: [
          "ADMIN_TOKEN",
          "PUBLIC_URL",
          "EMAIL_HOST",
          "EMAIL_PORT",
          "EMAIL_SECURE",
          "EMAIL_USER",
          "EMAIL_PASS",
          "EMAIL_FROM",
        ],
      },
    }),
  ],
});
