import { $env, z } from "alepha";
import { $storage } from "alepha/api/files";
import { $email } from "alepha/email";
import { $action, UnauthorizedError } from "alepha/server";

/**
 * Infrastructure spike: proves the Pi + Bay setup end to end before the real
 * app is written. Every endpoint needs the X-Spike-Token header, so the
 * deployed host is not an open upload or mail relay. Delete this controller
 * once the dry run passes.
 */
export class SpikeController {
  // Optional so the CLI can load the app at build time without production
  // secrets. Unset means every spike request is refused (see checkToken).
  protected readonly env = $env(
    z.object({
      SPIKE_TOKEN: z.text({ minLength: 16 }).optional(),
    }),
  );

  protected readonly photos = $storage({
    name: "spike-photos",
    mimeTypes: ["image/jpeg"],
    maxSize: 5,
  });

  protected readonly mail = $email({ name: "spike" });

  protected readonly tokenHeader = z.object({ "x-spike-token": z.text() });

  protected checkToken(headers: { "x-spike-token": string }) {
    const expected = this.env.SPIKE_TOKEN;
    if (!expected || headers["x-spike-token"] !== expected) {
      throw new UnauthorizedError("Bad spike token");
    }
  }

  uploadPhoto = $action({
    method: "POST",
    path: "/spike/photo",
    description:
      "Stores one JPEG through $storage, on the Pi's USB key under Bay.",
    schema: {
      headers: this.tokenHeader,
      body: z.object({ file: z.file() }),
      response: z.object({ id: z.text(), size: z.number() }),
    },
    handler: async ({ headers, body }) => {
      this.checkToken(headers);
      const stored = await this.photos.upload(body.file);
      return { id: stored.id, size: stored.size };
    },
  });

  countPhotos = $action({
    method: "GET",
    path: "/spike/photos",
    description: "Counts stored spike photos.",
    schema: {
      headers: this.tokenHeader,
      response: z.object({ total: z.number() }),
    },
    handler: async ({ headers }) => {
      this.checkToken(headers);
      const page = await this.photos.list({ size: 1 });
      return { total: page.page.totalElements ?? 0 };
    },
  });

  sendTestEmail = $action({
    method: "POST",
    path: "/spike/email",
    description: "Sends one test email through the configured SMTP account.",
    schema: {
      headers: this.tokenHeader,
      body: z.object({ to: z.email() }),
      response: z.object({ sent: z.boolean() }),
    },
    handler: async ({ headers, body }) => {
      this.checkToken(headers);
      await this.mail.send({
        to: body.to,
        subject: "Test Flashbak 📷",
        body: "<p>Si tu lis ceci, l'envoi d'email depuis le Pi fonctionne.</p>",
      });
      return { sent: true };
    },
  });
}
