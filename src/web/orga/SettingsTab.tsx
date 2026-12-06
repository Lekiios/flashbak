import { DateTimeProvider } from "alepha/datetime";
import { useClient, useInject } from "alepha/react";
import { type FormEvent, useState } from "react";

import type { AdminController } from "../../api/controllers/AdminController.ts";
import { statusOf } from "../statusOf.ts";
import { fromLocalInput, openNowPatch, toLocalInput, when } from "./time.ts";
import type { EventView } from "./types.ts";
import { useConfirm } from "./useConfirm.tsx";

const field =
  "w-full rounded-lg bg-stone-800 px-3 py-3 text-base outline-none ring-amber-400 focus:ring-2";

/** Event settings, editable during the party (Q20), and the reveal (Q24). */
export const SettingsTab = (props: {
  event: EventView;
  onChange: (event: EventView) => void;
  /** After a reset: the guests and photos lists are empty again. */
  onReset: () => Promise<void>;
}) => {
  const api = useClient<AdminController>();
  const clock = useInject(DateTimeProvider);
  const { ask, dialog } = useConfirm();
  const e = props.event;
  const [name, setName] = useState(e.name);
  const [password, setPassword] = useState(e.password ?? "");
  const [showPassword, setShowPassword] = useState(false);
  const [starts, setStarts] = useState(toLocalInput(e.sessionStartsAt));
  const [ends, setEnds] = useState(toLocalInput(e.sessionEndsAt));
  const [reveal, setReveal] = useState(toLocalInput(e.revealAt));
  const [roll, setRoll] = useState(e.defaultRollSize);
  const [birthday, setBirthday] = useState(e.birthdayRollSize);
  const [expected, setExpected] = useState(e.expectedGuests);
  const [message, setMessage] = useState("");
  /** A request is on its way: every action waits, so nothing is sent twice. */
  const [busy, setBusy] = useState(false);

  const save = async (
    body: NonNullable<Parameters<typeof api.updateEvent>[0]>["body"],
  ) => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const next = await api.updateEvent({ headers: {}, body });
      props.onChange(next);
      setStarts(toLocalInput(next.sessionStartsAt));
      setEnds(toLocalInput(next.sessionEndsAt));
      setReveal(toLocalInput(next.revealAt));
      setPassword(next.password ?? "");
      setMessage("Enregistré ✓");
    } catch (error) {
      setMessage(
        statusOf(error) === 400
          ? "Pas enregistré : les heures doivent se suivre (début, puis fin, puis révélation)."
          : "Pas enregistré : vérifie le réseau et réessaie.",
      );
    } finally {
      setBusy(false);
    }
  };

  /** Something in the form differs from what is saved. */
  const changed =
    name !== e.name ||
    (password !== "" && password !== (e.password ?? "")) ||
    starts !== toLocalInput(e.sessionStartsAt) ||
    ends !== toLocalInput(e.sessionEndsAt) ||
    reveal !== toLocalInput(e.revealAt) ||
    roll !== e.defaultRollSize ||
    birthday !== e.birthdayRollSize ||
    expected !== e.expectedGuests;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save({
      name,
      // Sent only when changed: an unchanged one needs no new hash.
      ...(password && password !== e.password ? { password } : {}),
      sessionStartsAt: fromLocalInput(starts),
      sessionEndsAt: fromLocalInput(ends),
      revealAt: fromLocalInput(reveal),
      defaultRollSize: roll,
      birthdayRollSize: birthday,
      expectedGuests: expected,
    });
  };

  const now = () => clock.nowISOString();

  const isOpen = e.phase === "open";

  /** The invitation link; after the reveal, the same link opens the album. */
  const link = e.password
    ? `${location.origin}/#k=${encodeURIComponent(e.password)}`
    : undefined;
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2_000);
  };

  const share = async () => {
    if (!link) return;
    await navigator
      .share({ title: e.name, url: link })
      // Closing the share sheet rejects: nothing to report.
      .catch(() => undefined);
  };
  const isRevealed = e.phase === "revealed";

  const open = async () => {
    const patch = openNowPatch(e, clock.nowMillis());
    const ok = await ask(
      "revealAt" in patch
        ? {
            title: "Rouvrir la session ?",
            message:
              "L'album était révélé : il redevient caché jusqu'à la prochaine révélation.",
            confirmLabel: "Ouvrir",
          }
        : {
            title: "Ouvrir la session maintenant ?",
            message: "Les invités peuvent photographier tout de suite.",
            confirmLabel: "Ouvrir",
          },
    );
    if (ok) await save(patch);
  };

  const end = async () => {
    const ok = await ask({
      title: "Terminer la session ?",
      message: "Plus personne ne pourra photographier.",
      confirmLabel: "Terminer",
      danger: true,
    });
    if (ok) await save({ sessionEndsAt: now() });
  };

  const revealNow = async () => {
    const ok = await ask({
      title: "Révéler l'album maintenant ?",
      message: isOpen
        ? "La session se termine et tout le monde voit toutes les photos, tout de suite."
        : "Tout le monde voit toutes les photos, tout de suite.",
      confirmLabel: "Révéler",
    });
    if (!ok) return;
    // Revealing ends a session still open: nobody shoots into a shown album.
    const at = now();
    await save(isOpen ? { sessionEndsAt: at, revealAt: at } : { revealAt: at });
  };

  const reset = async () => {
    const ok = await ask({
      title: "Tout effacer ?",
      message:
        "Toutes les photos et tous les invités sont effacés. Les réglages restent. Impossible à annuler.",
      confirmLabel: "Tout effacer",
      danger: true,
      typeWord: "RESET",
    });
    if (!ok || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const done = await api.reset({ headers: {}, body: { confirm: "RESET" } });
      await props.onReset();
      setMessage(
        `Remis à zéro : ${done.photos} photo(s) et ${done.guests} invité(s) effacés.`,
      );
    } catch {
      setMessage("Pas remis à zéro : vérifie le réseau et réessaie.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {dialog}
      <section className="space-y-2">
        <h2 className="text-sm font-bold text-stone-400 uppercase">
          Lien d'invitation
        </h2>
        {link ? (
          <>
            <p className="text-sm text-stone-400">
              {isRevealed
                ? "Le même lien ouvre maintenant l'album."
                : "Le même lien ouvrira l'album après la révélation."}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void copy()}
                className="rounded-lg bg-stone-800 py-3"
              >
                {copied ? "Copié ✓" : "Copier le lien"}
              </button>
              {"share" in navigator ? (
                <button
                  type="button"
                  onClick={() => void share()}
                  className="rounded-lg bg-stone-800 py-3"
                >
                  Partager…
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <p className="text-sm text-stone-400">
            Définis (ou retape) le mot de passe plus bas pour obtenir le lien.
          </p>
        )}
      </section>
      <section className="grid grid-cols-1 gap-2">
        <h2 className="text-sm font-bold text-stone-400 uppercase">
          Tout de suite
        </h2>
        <button
          type="button"
          onClick={() => void open()}
          disabled={busy || isOpen}
          className="rounded-lg bg-stone-800 py-3 disabled:opacity-40"
        >
          {isOpen ? "▶︎ Session en cours" : "▶︎ Ouvrir la session maintenant"}
        </button>
        <button
          type="button"
          onClick={() => void end()}
          disabled={busy || !isOpen}
          className="rounded-lg bg-stone-800 py-3 disabled:opacity-40"
        >
          {endLabel[e.phase] ?? "■ Terminer la session maintenant"}
        </button>
        <button
          type="button"
          onClick={() => void revealNow()}
          disabled={busy || isRevealed || e.phase === "before"}
          className="rounded-lg bg-amber-400 py-3 font-bold text-stone-950 disabled:opacity-40"
        >
          {isRevealed
            ? "✨ Album révélé"
            : e.phase === "before"
              ? "✨ Révéler (la session n'a pas commencé)"
              : "✨ Révéler maintenant"}
        </button>
        <p className="text-xs text-stone-500">
          Session : {when(e.sessionStartsAt)} → {when(e.sessionEndsAt)} ·
          Révélation : {when(e.revealAt)}
        </p>
      </section>

      <form onSubmit={submit} className="space-y-4">
        <h2 className="text-sm font-bold text-stone-400 uppercase">Réglages</h2>
        <Label text="Nom de la soirée">
          <input
            className={field}
            value={name}
            maxLength={80}
            onChange={(v) => setName(v.target.value)}
          />
        </Label>
        <Label text={`Mot de passe de l'invitation${passwordNote(e)}`}>
          <div className="flex gap-2">
            <input
              className={field}
              type={showPassword ? "text" : "password"}
              value={password}
              minLength={6}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="lettres, chiffres, tirets"
              onChange={(v) => setPassword(v.target.value)}
            />
            <button
              type="button"
              onClick={() => setShowPassword((shown) => !shown)}
              className="rounded-lg bg-stone-800 px-3 text-sm text-stone-300"
              aria-pressed={showPassword}
            >
              {showPassword ? "Masquer" : "Afficher"}
            </button>
          </div>
        </Label>
        <TimeField
          text="Début de la session (vide : ouverte)"
          value={starts}
          onChange={setStarts}
        />
        <TimeField
          text="Fin de la session (vide : pas de fin)"
          value={ends}
          onChange={setEnds}
        />
        <TimeField
          text="Révélation de l'album (vide : pas encore)"
          value={reveal}
          onChange={setReveal}
        />
        <div className="grid grid-cols-3 gap-3">
          <Label text="Pellicule">
            <input
              className={field}
              type="number"
              min={1}
              max={50}
              value={roll}
              onChange={(v) => setRoll(Number(v.target.value))}
            />
          </Label>
          <Label text="Anniversaire">
            <input
              className={field}
              type="number"
              min={1}
              max={50}
              value={birthday}
              onChange={(v) => setBirthday(Number(v.target.value))}
            />
          </Label>
          <Label text="Invités">
            <input
              className={field}
              type="number"
              min={1}
              max={200}
              value={expected}
              onChange={(v) => setExpected(Number(v.target.value))}
            />
          </Label>
        </div>
        <p className="text-xs text-stone-500">
          Plafond de la soirée : {e.photoCap} photos (invités × pellicule, +10
          %).
        </p>
        <button
          type="submit"
          disabled={busy || !changed}
          className="w-full rounded-lg bg-amber-400 py-3 font-bold text-stone-950 disabled:opacity-40"
        >
          Enregistrer
        </button>
        {message && <p className="text-center text-sm">{message}</p>}
      </form>

      <section className="space-y-2 rounded-lg border border-red-900 p-4">
        <h2 className="text-sm font-bold text-red-400 uppercase">
          Remettre à zéro
        </h2>
        <p className="text-sm text-stone-400">
          Efface toutes les photos et oublie tous les invités ({e.photos}{" "}
          photo(s) aujourd'hui). Les réglages restent. Les invités rouvrent le
          lien d'invitation pour une nouvelle pellicule.
        </p>
        <button
          type="button"
          onClick={() => void reset()}
          disabled={busy}
          className="w-full rounded-lg bg-red-900 py-3 font-bold text-red-100 disabled:opacity-40"
        >
          Tout effacer…
        </button>
      </section>
    </div>
  );
};

const endLabel: Record<string, string> = {
  before: "■ Terminer (la session n'a pas commencé)",
  closed: "■ Session terminée",
  revealed: "■ Session terminée",
};

const passwordNote = (e: EventView) => {
  if (!e.hasPassword) return " (pas encore défini)";
  // Set before the console kept it readable: only its hash exists.
  if (!e.password) return " (défini, retape-le pour pouvoir l'afficher)";
  return "";
};

const Label = (props: { text: string; children: React.ReactNode }) => (
  // oxlint-disable-next-line jsx-a11y/label-has-associated-control -- the control is the child
  <label className="block space-y-1 text-sm text-stone-300">
    <span>{props.text}</span>
    {props.children}
  </label>
);

const TimeField = (props: {
  text: string;
  value: string;
  onChange: (value: string) => void;
}) => (
  <Label text={props.text}>
    <div className="flex gap-2">
      <input
        className={field}
        type="datetime-local"
        value={props.value}
        onChange={(v) => props.onChange(v.target.value)}
      />
      <button
        type="button"
        onClick={() => props.onChange("")}
        className="rounded-lg bg-stone-800 px-3 text-stone-400"
        aria-label="Effacer"
      >
        ✕
      </button>
    </div>
  </Label>
);
