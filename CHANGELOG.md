# Changelog

All notable changes to Flashbak are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Alepha 0.41 project (React, SQLite), Node 26, yarn 4.
- Bay deploy configuration for the Raspberry Pi (`production` environment on
  `elsl-server.freeboxos.fr`).
- SMTP email, enabled only when `EMAIL_HOST` is set.
- Initial database migrations (SQLite and Postgres folders, as Alepha requires).
- Raspberry Pi, Bay and Freebox setup guide in `docs/pi-setup.md`.
- README and this changelog.
- `yarn backup`: copies production photos and the database from the Pi to the laptop.
- `@types/node` as a dev dependency: the app only runs on Node.
- GitHub Actions CI: `yarn verify` on every push and pull request, Node 26, yarn cache.
- Git flow guide in `docs/git-flow.md`.
- Event access (Q8): the event password from the invitation link (`#k=…`) or typed from a public QR code is exchanged for a signed HttpOnly device cookie; wrong attempts limited per browser and per IP; changing the password keeps devices already in.
- First-use screen (Q9): first name, optional email and the sharing notice, in French.
- `events` and `devices` tables, and a minimal organizer endpoint `PATCH /api/admin/event` behind `ADMIN_TOKEN`.
- Server-side roll (Q12): `photos` table and `POST /api/guest/photos`, which stores the full and album JPEGs once per `clientId` (safe to retry), refuses a shot when the roll is full or outside the session, and takes offline shots up to a day after the reveal. The roll size comes from the guest, the birthday person or the event; the guest screen shows the shots left.
- Photographer credit (Q14): the first name can change until the reveal and applies to every photo of the device; a first name already taken asks for an initial.
- Disposable camera screen (Q10): rear camera in the page, big shutter, film counter, flash (on screen, plus the phone's light where the browser allows it) and shutter sound; the camera prompt is explained first, and a refused permission shows how to allow it again.
- Wind gesture (Q11): a thumb wheel to swipe after each shot arms the next one, with clicks and haptics on Android.
- Photos encoded on the phone (Q15): a full JPEG (longest side 2048 px) and an album one (1024 px), sent in order and retried while the page stays open.
- Collective counter (Q13): the camera screen shows how many photos the whole party has taken. The page refreshes it every 5 seconds, which also brings the organizer's roll and session changes to phones already shooting.
- Offline capture (Q16): every shot is saved on the phone (IndexedDB) before it is sent, and leaves only once the server has it; a closed tab or a reload loses nothing. Sending is retried on load, when the network returns, when the page comes back and every 30 seconds. Each confirmed shot shows "Photo n°N au labo ✓"; offline, the screen says how many photos wait on the phone.
- Service worker (Q18): the page reopens without network after a first visit, on the guest's last known state; on Android, Background Sync sends waiting shots even with the page closed.
- The "roll at the lab" screen gives the reveal time (Q19).
- Organizer console at `/orga` (Q20–Q24): opened by the secret link `/orga#t=<ADMIN_TOKEN>`, which is traded once for a signed HttpOnly cookie (60 days) and removed from the address bar. Three tabs: guests, photos, settings.
- Event settings during the party (Q20, Q24): name, password, session start and end, reveal (each time can be cleared), roll sizes and expected guests; one tap opens the session, ends it or reveals now. Changes reach phones within 5 seconds.
- Live participants (Q21): every guest with shots taken and left and their last shot; set the birthday person, give or take a shot, reset to the event's roll, block a device.
- Moderation (Q22): every photo with its photographer, hide or show it, download the full size, delete it with both files.
- Abuse controls (Q23): a blocked device cannot upload; the whole event stops at a photo cap (expected guests' rolls + 10 %); one phone cannot send two shots less than 1.5 s apart.
- `GET/PATCH /api/admin/event`, `/api/admin/guests`, `/api/admin/photos` and `/api/admin/photos/:id/:size`, with the `X-Admin-Token` header or the organizer cookie.
- Reset (`/orga` → Réglages → "Tout effacer…", or `POST /api/admin/reset` with `{"confirm":"RESET"}`): deletes every photo with its files, forgets every guest and puts every setting back to its default (name, password, session and reveal times, rolls, retention). The old invitation links stop working until a new password is set; a shot still waiting on a phone from before the reset is refused for good (410) and leaves the phone.
- The organizer sees the invitation password in Réglages, hidden by default with an "Afficher / Masquer" button. A password set before this shows as set: type it again once to make it visible.
- Album (Q26): after the reveal, the invitation link and QR codes open the album, no first name needed. Every photo the organizer did not hide, in the order taken; filter by photographer; full-screen viewer with swipe; download at full size. `GET /api/album` and `/api/album/photos/:id/:size`, guests only, cached privately for 30 days.
- Nothing before the reveal (Q25): the album and its images answer 403 to every guest, the birthday person included; Alepha's own `/api/files` and `/public/files` routes never serve a photo, before or after.
- "Lien d'invitation" in Réglages: copy or share the invitation link, which also opens the album after the reveal.
- `robots.txt` refuses every crawler (Q30), next to the `noindex` meta tag; album images carry `X-Robots-Tag: noindex`.
- Album zip (Q27): the whole album in one download, every visible photo in both sizes (`flashbak/photos/` and `flashbak/petites/`, named `007-Léa-3.jpg`), hidden ones left out. The Pi builds it on the first ask after the reveal and keeps it until the photos change; it is served from disk with HTTP Range, so a cut download resumes. Plain stored zip, no new dependency. Button on the album page.
- Retention (Q29): the album is deleted a set number of days after the reveal (30 by default, "Conservation" in Réglages): every photo with its files, the zip and every guest (names, emails), by an hourly job; the settings stay. The album then says it was deleted. `yarn backup:purge` deletes the laptop copy (asks first); `yarn backup` says when the retention ends and no longer copies the zip.
- "Liens à partager" at the top of Réglages: the invitation link and, once built, the zip link (`/zip#k=…`, which gets the phone in and downloads the zip), each shown in full with Copier and Partager.
- The organizer's reset also deletes the zip.
- The retention purge (Q29) deletes photos, guests and the zip but keeps the settings, so the old link still opens the "album deleted" page; only "Tout effacer" resets the settings.
- Load test (Q31): `node scripts/load-test.mjs --url <site>` sends N guests' rolls at once, checks nothing is lost or stored twice, then opens every album and downloads the zip in parallel; it runs "Tout effacer" and puts the settings back at the end (`--keep`, `--restore`). `scripts/pi-watch.sh` samples the app's memory, CPU and load on the Pi meanwhile.
- Reveal emails (Q28): once the album is revealed, every guest who left an email gets the album link (the invitation link, so it opens on any device) and the date it will be deleted. A job looks every 5 minutes; a guest is claimed before the send, so nobody is mailed twice, and a failed send is tried again on the next run. Blocked guests get nothing. Sent through Gmail SMTP when `EMAIL_HOST` is set (written to files in development); the link uses `PUBLIC_URL`, which production must set.
- `yarn dev:phone`: the dev server reachable from a phone on the Wi-Fi over HTTPS, so camera changes can be tried on a phone without deploying. It prints QR codes in the terminal, one for the guest page and one that opens the organizer console logged in with the local token, drawn by our own small encoder (`src/web/qr.ts`, no dependency, reusable for the party's cards). A local certificate authority is created once with openssl in `.dev-cert/`; see "Testing on a phone without deploying" in the README.

### Changed

- Alepha 1.0.0 (from 0.41). `.alepha/lore.json` names the Lore instance
  (`https://lore.alepha.app`): the 1.0 `lore` CLI has no default one.

### Fixed

- Organizer buttons follow the party's state: "Ouvrir" is off while the session is open, "Terminer" works only while it is open, "Révéler" is off before the session and once revealed. Revealing during the session ends it at the same moment.
- Event times must follow each other (start, then end, then reveal); the API refuses others with 400 and the console says why.
- "Enregistrer" is off until something changed; every organizer action is locked while its request is on its way, so a double tap sends nothing twice, and a failed one says so.
- A guest's roll cannot go below the shots already taken, or above 50.
- Every organizer confirmation (open, end, reveal, reset, delete a photo, block a guest) is an in-page dialog instead of the browser's: phones could silence those, and the RESET prompt left the keyboard open after confirming.
- "Ouvrir la session maintenant" reopens a session that was ended or revealed: it clears an end or reveal time already passed (asking first when the album was revealed).
- The camera screen fits the phone's screen and no longer scrolls: the viewfinder takes the height left by the counter, shutter and wheel.
- The camera opens the phone's main rear lens, not the ultra-wide or telephoto some phones give by default; the choice is remembered on the phone.
- "Tout effacer" also stops the session, with every date field left empty. A session opens only at a start date: an empty start means not open yet (it used to mean open), and "Ouvrir la session maintenant" is always available and sets the start to the current time.
- "Révéler" waits for a first photo, and opening a session with no password yet says nobody can join until one is set.
- Saving dates that open, stop, reveal or hide the album asks first, like the buttons do (the console computes the phase with the server's own rule, `src/api/phase.ts`), and so does a retention so short the album would be deleted within the hour.
- "Révéler maintenant" works from a stopped session too, and ends the session itself when its end is still to come; it waits only for a start still to come or a first photo.
- A shot sent while the session is not open (start cleared or moved later during the party) gets a 425 "try later" instead of a 403: the phone keeps it and it lands once the session opens again, instead of being dropped.
- An album deleted by the retention stays deleted when the retention is lengthened afterwards (it used to show as an empty, undeleted album).
- Flash in the dark (Q33): the phone's light comes on as the finger touches the shutter, and the shot waits until the picture has clearly brightened from before the light and stopped changing (at most 1.2 s after the light came on, mostly during the press; no wait in a bright room) instead of a fixed 250 ms. A photo that still comes out dark is brightened with a gamma curve (shadows lifted, highlights kept, capped), except a nearly black frame, which stays dark instead of turning into a grey fog of noise. Phones with no light for web pages, like iPhones, get the brightening too. The shot fires when the finger lifts instead of on a "click", which Android dropped after a long press or a slight slide, leaving the light on with no photo.

### Removed

- The scaffold's hello-world endpoint and welcome page; `/` is now the guest page.
