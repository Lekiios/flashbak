import { $env, $inject, AlephaError, z } from "alepha";
import { $job } from "alepha/api/jobs";
import { DateTimeProvider } from "alepha/datetime";
import { $email } from "alepha/email";
import { $logger } from "alepha/logger";
import { $repository } from "alepha/orm";

import { type DeviceRow, deviceEntity } from "../entities/deviceEntity.ts";
import { type EventRow } from "../entities/eventEntity.ts";
import { EventService } from "./EventService.ts";

/**
 * Reveal emails (Q28, F7, D-003): once the album is revealed, every guest
 * who left an email gets its link, once. A job looks every 5 minutes, so the
 * mails leave within minutes of the reveal. A guest is claimed before the
 * send, so two runs can never mail the same guest; a failed send is released
 * and tried again on the next run.
 */
export class AlbumMailService {
  protected readonly events = $inject(EventService);
  protected readonly devices = $repository(deviceEntity);
  protected readonly time = $inject(DateTimeProvider);
  protected readonly log = $logger();
  protected readonly mail = $email({ name: "album-link" });
  /** Where links point when PUBLIC_URL is unset outside production. */
  protected readonly devUrl = "http://localhost:5173";
  protected readonly env = $env(
    z.object({
      /** The site's address, for the link (https://elsl-server.freeboxos.fr). */
      PUBLIC_URL: z.text().optional(),
      NODE_ENV: z.text().optional(),
    }),
  );

  sendDue = $job({
    name: "album.mail-links",
    description:
      "Emails the album link to every guest who left an email, once the album is revealed.",
    cron: "*/1 * * * *",
    lock: true,
    handler: async () => {
      await this.sendLinks();
    },
  });

  /** Mails every guest still waiting; how many mails left. */
  async sendLinks(): Promise<number> {
    const event = await this.events.get();
    if (this.events.phase(event) !== "revealed") return 0;
    if (this.events.isPurged(event)) return 0;
    const site = this.site();
    if (!site) {
      this.log.warn("PUBLIC_URL is not set: album emails are not sent");
      return 0;
    }
    const waiting = await this.devices.findMany({
      where: {
        email: { isNotNull: true },
        albumMailedAt: { isNull: true },
        blocked: { eq: false },
      },
    });
    let sent = 0;
    for (const device of waiting) {
      if (await this.sendTo(device, event, site)) sent += 1;
    }
    if (sent) this.log.info("Album link mailed", { sent });
    return sent;
  }

  protected async sendTo(
    device: DeviceRow,
    event: EventRow,
    site: string,
  ): Promise<boolean> {
    if (!device.email) return false;
    // Claimed first: a guest another run already took is skipped.
    const claimed = await this.devices.updateMany(
      { id: { eq: device.id }, albumMailedAt: { isNull: true } },
      { albumMailedAt: this.time.now().toISOString() },
    );
    if (claimed.length === 0) return false;
    try {
      await this.mail.send({
        to: device.email,
        ...this.message(device, event, site),
      });
      return true;
    } catch (error) {
      await this.devices.updateMany(
        { id: { eq: device.id } },
        { albumMailedAt: null },
      );
      this.log.warn("Album email failed: retried on the next run", {
        device: device.id,
        error,
      });
      return false;
    }
  }

  /** The site's origin, without a trailing slash. */
  protected site(): string | undefined {
    const url = this.env.PUBLIC_URL?.trim();
    if (url) return url.replace(/\/+$/, "");
    return this.env.NODE_ENV === "production" ? undefined : this.devUrl;
  }

  /** The invitation link opens the album after the reveal, on any device. */
  albumLink(event: EventRow, site: string): string {
    const key = event.password
      ? `#k=${encodeURIComponent(event.password)}`
      : "";
    return `${site}/${key}`;
  }

  message(
    device: DeviceRow,
    event: EventRow,
    site: string,
  ): { subject: string; body: string; text: string } {
    const link = this.albumLink(event, site);
    const name = event.name;
    const hello = device.firstName ? `Salut ${device.firstName} !` : "Salut !";
    const expires = this.events.expiresAt(event);
    const until = expires
      ? `L'album reste en ligne jusqu'au ${this.day(expires)} : télécharge tes photos préférées d'ici là.`
      : "";
    const subject = `Les photos de « ${name} » sont développées`;
    const text = [
      hello,
      "",
      `La pellicule de « ${name} » est développée : toutes les photos de la soirée t'attendent.`,
      "",
      link,
      "",
      until,
      "",
      "Flashbak, l'appareil photo jetable de la soirée",
    ]
      .filter((line, i, all) => line !== "" || all[i - 1] !== "")
      .join("\n");
    const h = (text: string) => this.escapeHtml(text);
    // The brand in a mail (D-013): paper, the wordmark, a cerise button
    // with ink text. Inline styles and system fonts only: mail clients drop
    // style sheets and web fonts. The mark is the app icon, so it needs no
    // other file.
    const display =
      "'Arial Narrow','Helvetica Neue Condensed','Roboto Condensed',Impact,Arial,sans-serif";
    const sans =
      "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
    const body = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="color-scheme" content="light"></head><body style="margin:0;padding:0;background:#fff6e6;color:#15120f;font-family:${sans}">
<div style="background:#fff6e6;padding:32px 20px">
<div style="max-width:480px;margin:0 auto">
<p style="margin:0 0 28px"><img src="${h(site)}/icon-192.png" width="32" height="32" alt="" style="vertical-align:middle;border-radius:7px;border:0"> <span style="vertical-align:middle;font-family:${display};font-size:26px;font-weight:800;letter-spacing:.01em;color:#15120f">FLASHBAK</span></p>
<p style="font-family:${display};font-size:28px;font-weight:800;line-height:1.15;margin:0 0 16px">${h(hello)}</p>
<p style="font-size:16px;line-height:1.5;margin:0">La pellicule de « ${h(name)} » est développée : toutes les photos de la soirée t'attendent.</p>
<p style="margin:28px 0"><a href="${h(link)}" style="display:inline-block;background:#ff3d7f;color:#15120f;padding:14px 28px;border-radius:999px;font-size:17px;font-weight:700;text-decoration:none">Voir l'album</a></p>
${until ? `<p style="color:#5e544a;font-size:14px;line-height:1.5">${h(until)}</p>` : ""}
<p style="color:#5e544a;font-size:12px;line-height:1.5;margin-top:28px">Le bouton ne marche pas ? Copie ce lien : <br>${h(link)}</p>
</div></div></body></html>`;
    return { subject, body, text };
  }

  protected escapeHtml(text: string): string {
    return text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  /** "6 janvier", in Paris time. */
  protected day(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) throw new AlephaError(`Bad date: ${iso}`);
    return new Intl.DateTimeFormat("fr-FR", {
      day: "numeric",
      month: "long",
      timeZone: "Europe/Paris",
    }).format(date);
  }
}
