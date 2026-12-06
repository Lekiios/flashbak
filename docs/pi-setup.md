# Raspberry Pi 3 setup (Bay host)

Goal: the Pi serves the app at `https://elsl-server.freeboxos.fr`. It boots from
the SD card and keeps everything that writes a lot (Docker, Bay, the database,
swap) and **the photos** on the 128 GB USB SSD key. Nothing goes to the cloud.

Do the steps in order. Each one ends with a check.

---

## The Pi as it is (read on 2026-12-05)

|                  |                                                                                                                                                                                                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Board            | Raspberry Pi 3 Model B Plus Rev 1.3, 4 cores, 904 MiB RAM                                                                                                                                                                                                                                                     |
| OS               | Raspberry Pi OS Lite 64-bit, image of 2026-12-04, Debian 13 **trixie**, kernel 6.18 (`aarch64`)                                                                                                                                                                                                               |
| Hostname         | `raspberry` (also `raspberry.local` on the LAN)                                                                                                                                                                                                                                                               |
| Deploy user      | `deploy` (uid 1002) in group `bay-control`, same SSH key as `dev`, no sudo. Laptop alias `flashbak-pi`                                                                                                                                                                                                        |
| Admin user       | `dev`, in group `sudo`. **`sudo` asks for the password.** Raspberry Pi OS shares one sudo ticket across all sessions (`/etc/sudoers.d/010_global-tty`), so after `sudo -v` in one SSH session, other sessions can use sudo for 15 min. SSH is **keys only** (`PasswordAuthentication no`, set by cloud-init). |
| SSH key (laptop) | `~/.ssh/id_ed25519_raspberry` (must be mode 600)                                                                                                                                                                                                                                                              |
| Network          | **Ethernet** `eth0` (gigabit link; about 300 Mbit/s in practice on a 3B+), static lease `192.168.1.137/24`, gateway `192.168.1.1`. Wi-Fi turned off (`nmcli radio wifi off`, persists across reboots) since 2026-12-06                                                                                        |
| MAC addresses    | wlan0 `b8:27:eb:bc:7b:21`, eth0 `b8:27:eb:e9:2e:74`                                                                                                                                                                                                                                                           |
| Public IPv6      | the Pi has its own global address on eth0 (`2a01:e0a:d19:19d0:ba27:ebff:fee9:2e74`), but the AAAA record of `elsl-server.freeboxos.fr` is the Freebox's (`…::1`)                                                                                                                                              |
| SD card          | 29.5 GB: `/boot/firmware` 512 MB vfat and `/` 29 GB ext4 (2.8 GB used)                                                                                                                                                                                                                                        |
| Swap             | `rpi-swap` 1.2.4: zram 904 MB, with its writeback file on the key at `/mnt/ssd/swap` (1 GiB) since 2026-12-05 (step 5 done). The old `/var/swap` was deleted                                                                                                                                                  |
| cgroup           | v2, controllers `cpuset cpu io memory pids`. Memory enabled on 2026-12-05 (step 3 done; the old boot line is in `cmdline.txt.bak`)                                                                                                                                                                            |
| USB key          | SanDisk Extreme Pro 128 GB, ext4 `ssd`, mounted at `/mnt/ssd` via fstab (UUID `127420e2-…`), 111 GB free, about 29 MB/s read and 12 MB/s write (USB 2)                                                                                                                                                        |
| Clock            | Europe/Paris, NTP active and synchronized                                                                                                                                                                                                                                                                     |
| Installed        | Docker 29.10.1 + Compose 5.8.1 (data-root `/mnt/ssd/docker`, log driver `local`), Bay 0.41.0 (`/opt/bay/bin/bay`, root `/mnt/ssd/bay`, Let's Encrypt **production** certificate since 2026-12-06, valid to 2027-03-06, renewed automatically). No git or Node: builds happen on the laptop                    |
| Provisioning     | cloud-init (Raspberry Pi Imager): it owns the hostname, the user and the SSH settings                                                                                                                                                                                                                         |

---

## 0. What you need

- The Pi above, official 2.5 A power supply.
- **An Ethernet cable to the Freebox** for the party night (see step 2).
- The 128 GB USB SSD key: SanDisk Extreme Pro, already set up. Steps 3–8 are done (2026-12-05).
- Later, for email (Q28): a dedicated Gmail account "Flashbak" with 2-step verification on (for the app password).

## 1. Connect and update

Already flashed with Raspberry Pi Imager: Raspberry Pi OS Lite (64-bit),
hostname `raspberry`, user `dev`, SSH keys only. Bay only ships arm64, so the
OS has to stay 64-bit.

On the laptop, in `~/.ssh/config`:

```
Host pi
  HostName 192.168.1.137
  User dev
  IdentityFile ~/.ssh/id_ed25519_raspberry
  IdentitiesOnly yes
  IdentityAgent none
```

`IdentityAgent none` skips the GNOME keyring agent, which refused to sign with
this key.

```bash
ssh pi
sudo apt update && sudo apt full-upgrade -y && sudo reboot
```

## 2. Ethernet and a fixed LAN address (done 2026-12-06)

The Pi runs on **Ethernet** at **`192.168.1.137`**. It's steadier than Wi-Fi
with 20 phones uploading.

1. Freebox OS → _Paramètres de la Freebox → DHCP → Baux statiques_: a lease for
   the Ethernet MAC `b8:27:eb:e9:2e:74` → `192.168.1.137`.
2. A newly plugged cable gets an ordinary DHCP address first (we got `.188`).
   Renew it so it picks up the static lease:
   `sudo nmcli connection down netplan-eth0; sudo nmcli connection up netplan-eth0`.
3. On the laptop, point `~/.ssh/config` at `.137`. SSH sees a new address, so
   check that its host key matches the old one before trusting it.
4. Turn Wi-Fi off **from an Ethernet session**, so the Pi has a single address
   (otherwise the cut drops your own connection): `sudo nmcli radio wifi off`.

The Wi-Fi lease (`b8:27:eb:bc:7b:21` → `.136`) can be removed from the Freebox.

## 3. Turn on memory limits (cgroup)

The memory controller is missing today (`cpuset cpu io pids`), and Bay needs it
to cap each app's RAM. `cmdline.txt` is a **single line**: append to it, don't
add a new line.

```bash
sudo cp /boot/firmware/cmdline.txt /boot/firmware/cmdline.txt.bak
sudo sed -i '1 s/$/ cgroup_enable=memory cgroup_memory=1/' /boot/firmware/cmdline.txt
cat /boot/firmware/cmdline.txt
sudo reboot
```

Check after the reboot:

```bash
cat /sys/fs/cgroup/cgroup.controllers   # must now list "memory"
```

## 4. Mount the USB SSD key

Plug it in. **This erases the key:**

```bash
lsblk -o NAME,SIZE,TYPE,TRAN,MODEL      # the key shows as sda, TRAN usb
sudo parted /dev/sda --script mklabel gpt mkpart data ext4 0% 100%
sudo mkfs.ext4 -L ssd /dev/sda1
sudo mkdir -p /mnt/ssd
UUID=$(sudo blkid -s UUID -o value /dev/sda1)
echo "UUID=$UUID /mnt/ssd ext4 defaults,noatime,nofail,x-systemd.device-timeout=10s 0 2" | sudo tee -a /etc/fstab
sudo systemctl daemon-reload && sudo mount -a && df -h /mnt/ssd
```

`nofail` lets the Pi boot even without the key. Steps 6 and 7 make Docker and Bay
**refuse to start** without it, so nothing ever writes to the SD card by accident.

## 5. Swap: zram in RAM, the backing file on the key

On trixie, swap is managed by **`rpi-swap`**, not `dphys-swapfile`. By default it
runs zram and writes idle pages back to `/var/swap` **on the SD card**. A drop-in
moves that file to the key (see `man swap.conf`):

```bash
sudo mkdir -p /etc/rpi/swap.conf.d
printf '[Main]\nMechanism=zram+file\n\n[File]\nPath=/mnt/ssd/swap\nFixedSizeMiB=1024\n' \
  | sudo tee /etc/rpi/swap.conf.d/50-ssd.conf
sudo reboot
```

rpi-swap's generator adds `RequiresMountsFor=/mnt/ssd/swap`, so swap waits for
the key at boot. If the key is missing, the Pi boots **without swap**, which is
harmless.

Check after the reboot (no sudo needed):

```bash
cat /proc/swaps                                   # /dev/zram0
cat /sys/block/zram0/backing_dev                  # /dev/loop0
cat /sys/block/loop0/loop/backing_file            # /mnt/ssd/swap
```

Then free the 900 MB left on the SD card:

```bash
sudo rm /var/swap
```

Optional, easier on the SD card: keep system logs in RAM.

```bash
sudo mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]\nStorage=volatile\n' | sudo tee /etc/systemd/journald.conf.d/volatile.conf
sudo systemctl restart systemd-journald
```

## 6. Docker on the key

Write Docker's config **before** installing it, so its very first start already uses the key:

```bash
sudo mkdir -p /etc/docker /mnt/ssd/docker
echo '{ "data-root": "/mnt/ssd/docker", "log-driver": "local" }' | sudo tee /etc/docker/daemon.json

sudo mkdir -p /etc/systemd/system/docker.service.d
printf '[Unit]\nRequiresMountsFor=/mnt/ssd\n' | sudo tee /etc/systemd/system/docker.service.d/ssd.conf
```

Docker itself is installed by the Bay installer in the next step.

## 7. Install Bay

```bash
curl -sSL https://alepha.dev/bay/install.sh | sudo sh
docker info --format '{{.DockerRootDir}} {{.CgroupVersion}}'   # /mnt/ssd/docker 2
```

Create the systemd unit. It puts Bay's data on the key and serves the Freebox hostname.
It starts on **Let's Encrypt staging** first, because production certificate quotas burn fast.
Replace the email address with yours:

```bash
sudo mkdir -p /mnt/ssd/bay
sudo tee /etc/systemd/system/bay.service >/dev/null <<'EOF'
[Unit]
Description=Bay - Alepha application server
After=network-online.target docker.service
Wants=network-online.target
RequiresMountsFor=/mnt/ssd

[Service]
Type=simple
Restart=always
RestartSec=2
WorkingDirectory=/opt/bay
RuntimeDirectory=bay
RuntimeDirectoryMode=0755
ExecStart=/opt/bay/bin/bay serve \
  --root /mnt/ssd/bay \
  --base-domain elsl-server.freeboxos.fr \
  --addr :80 \
  --tls --tls-addr :443 \
  --acme-email YOUR_EMAIL@gmail.com \
  --acme-ca https://acme-staging-v02.api.letsencrypt.org/directory \
  --control-socket /run/bay/control.sock

[Install]
WantedBy=multi-user.target
EOF
sudo bay doctor
sudo systemctl daemon-reload && sudo systemctl enable --now bay
sudo bay status
```

Once Bay is running, a plain `sudo bay doctor` reports free disk for the
installer's default `/opt/bay/data` (on the SD card, unused). The real root is
`/mnt/ssd/bay`: check it with `df -h /mnt/ssd`.

Do **not** add `PrivateTmp=yes` to the unit: it breaks deploys that carry secrets.

## 8. Deploy user

```bash
sudo adduser --disabled-password --gecos "" deploy
sudo usermod -aG bay-control deploy
sudo mkdir -p /home/deploy/.ssh
sudo cp ~/.ssh/authorized_keys /home/deploy/.ssh/
sudo chown -R deploy:deploy /home/deploy/.ssh && sudo chmod 700 /home/deploy/.ssh
```

On your **laptop**, add to `~/.ssh/config`:

```
Host flashbak-pi
  HostName 192.168.1.137
  User deploy
  IdentityFile ~/.ssh/id_ed25519_raspberry
  IdentitiesOnly yes
  IdentityAgent none
```

(`flashbak-pi` is the alias `alepha.config.ts` deploys to.)

Then check from the laptop:

```bash
ssh flashbak-pi 'groups; command -v bay; bay status'
```

## 9. Freebox: ports and public IP

1. **Full-stack IPv4.** Freebox OS → _Paramètres → État de la Freebox / Mode réseau_.
   If the IP is shared ("IP partagée", only a port range), ask for a full-stack IPv4
   in your Free subscriber area (_Ma Freebox → Demander une adresse IP fixe V4 full-stack_).
   It's free and takes about 30 minutes.
2. **The Freebox's own remote access must not use ports 80/443.** _Paramètres → Accès à distance_: give it a high port.
3. **Port forwarding.** _Paramètres → Gestion des ports_: TCP 80 → 192.168.1.137:80, and TCP 443 → 192.168.1.137:443.

### IPv6: tested from 4G on 2026-12-06, fine

`elsl-server.freeboxos.fr` has an **IPv6 (AAAA) record pointing to the Freebox
itself**, not to the Pi, and the Freebox drops those requests silently.

Result from a phone hotspot:

- `curl -4` reached Bay;
- `curl -6` timed out;
- a plain `curl`, which tries both like a browser does, fell back to IPv4 and answered in 0.44 s.

Browsers do the same (Happy Eyeballs), so the domain stays.

Test commands (laptop on the phone's hotspot; before the first deploy, Bay
answers `no app registered for host …` on port 80):

```bash
curl -4 ifconfig.me                       # must NOT be the home IP 82.66.23.161
curl -4 -i -m 10 http://elsl-server.freeboxos.fr/
curl -6 -i -m 10 http://elsl-server.freeboxos.fr/
curl -i -m 15 -w '\n-- via %{remote_ip}, total %{time_total}s\n' http://elsl-server.freeboxos.fr/
```

**Still to confirm:** Let's Encrypt validates over IPv6 first. If the first deploy
gets no certificate, switch to a DuckDNS name (D-002).

## 10. Photos stay on the Pi, plus a copy on the laptop

Photos are **not** sent to the cloud. With no S3 bucket configured in Bay
(no `bay config s3:apps`), every `$storage` upload is written to the app's
`storage/` directory under Bay's root, which is on the USB key (`/mnt/ssd/bay`).
Nothing to configure here. Just **don't** run `bay config s3:apps`.

The app's folder (checked on the first deploy, 2026-12-06):

```
/mnt/ssd/bay/apps/flashbak-production/
├── data/app.db        # SQLite database
├── storage/           # uploaded files, one folder per $storage (e.g. spike-photos/)
├── releases/          # the last releases, for rollback
└── scratch/
```

**Backups.** Bay only backs up to S3, so without a bucket it backs up nothing.
The USB key is the only copy of the photos. From the party night until the end
of the 30 days, copy the app's data to the laptop.

One command, from the project folder on the laptop:

```bash
yarn backup
```

It asks for the Pi's sudo password once (`ssh -t pi sudo -v`), then rsyncs the
app's `storage/` and `data/` to `~/flashbak-backup/` ([scripts/backup.sh](../scripts/backup.sh)).
Files are only added or updated, never deleted. Bay's certificates and state
stay on the Pi. Tested 2026-12-06: the copied `app.db` passes
`PRAGMA integrity_check` (rollback journal, not WAL, so the file alone is enough).

Backups are manual, on purpose: there are only two runs to do.

Run it the morning after the party, before the reveal, and again after the
24 h late-photo window. `sudo bay status` will warn that uploads aren't backed
up: that's expected.

**Space.** A 20-guest night (D-009) is about 300 MB of photos plus about the same for
the zip, on 111 GB. Check with `df -h /mnt/ssd`.

## 11. First deploy (from the laptop)

`.env.production` already exists in the project (gitignored, mode 600), with a
generated `SPIKE_TOKEN`. The first deploy goes **without email**: the `EMAIL_*`
lines stay commented out, and the app starts without SMTP.

Email comes later (Lore Q28). The sender is a **dedicated Gmail account named
Flashbak**, not your personal one. Once it's created and verified:
_Flashbak account → Security → App passwords_ → create one called "flashbak",
then uncomment and fill in the lines and redeploy:

```bash
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=465
EMAIL_SECURE=true
EMAIL_USER=FLASHBAK_ADDRESS@gmail.com
EMAIL_PASS=<the 16-letter app password>
EMAIL_FROM="Flashbak <FLASHBAK_ADDRESS@gmail.com>"
```

```bash
npx alepha infra login --env production   # checks the SSH key, group and socket; changes nothing
npx alepha deploy --env production
```

Then on the Pi, cap the app's memory (1 GB total, shared with Docker and Bay).
Done 2026-12-06; the cap survives redeploys:

```bash
sudo BAY_SOCKET=/run/bay/control.sock bay harden flashbak/production --memory 384m
```

## 12. The test (from 4G, not home Wi-Fi)

```bash
H=https://elsl-server.freeboxos.fr; T=<SPIKE_TOKEN>
curl $H/   # Bay answers 404 for /health on the public side, by design
curl -H "x-spike-token: $T" -F 'file=@photo.jpg;type=image/jpeg' $H/api/spike/photo
curl -H "x-spike-token: $T" $H/api/spike/photos
curl -H "x-spike-token: $T" -H 'content-type: application/json' -d '{"to":"you@gmail.com"}' $H/api/spike/email   # later, once Flashbak is set up (Q28)
```

Expected results:

- `/` answers 200 (the placeholder page).
- The upload answers `{"id":…,"size":…}`, the count goes up, a wrong token gets 401.
- The photo appears under the app's `storage/spike-photos/` on `/mnt/ssd/bay` (step 10).
- The email arrives, and not in spam (later, Q28).
- `bay status` warns that backups never ran: expected, there is no S3 destination
  (photos are backed up by rsync, step 10). After the first deploy, acknowledge the
  empty database once with `bay restore flashbak/production --dismiss`.

Add `-k` to each `curl` while the certificate still comes from staging.

**When everything passes:** remove the `--acme-ca …staging…` line from
`/etc/systemd/system/bay.service`, then:

```bash
sudo systemctl daemon-reload && sudo systemctl restart bay
```

Bay keeps certificates per CA (`/mnt/ssd/bay/certs/certificates/<ca>/`), so it
requests a fresh production one on the next HTTPS request; no redeploy needed.
Check that `curl -I https://elsl-server.freeboxos.fr/` works without `-k`.

Done 2026-12-06: production certificate issued in 26 s (HTTP-01 over IPv4),
valid until 2027-03-06 and renewed automatically. HTTP answers 308 to HTTPS.
The staging unit is kept as `/etc/systemd/system/bay.service.staging.bak`.

## Day-to-day

| What                                  | Command (on the Pi, with `BAY_SOCKET=/run/bay/control.sock`) |
| ------------------------------------- | ------------------------------------------------------------ |
| Health                                | `sudo bay status`, `sudo bay doctor`                         |
| App logs                              | `sudo bay logs flashbak/production`                          |
| Bay logs                              | `journalctl -u bay -f`                                       |
| Memory                                | `free -h`, `docker stats --no-stream`                        |
| Disk                                  | `df -h /mnt/ssd`                                             |
| Copy photos to the laptop             | `yarn backup` (from the project folder)                      |
| Clock (the reveal time depends on it) | `timedatectl` must say "System clock synchronized: yes"      |
