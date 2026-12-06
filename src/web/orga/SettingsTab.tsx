import { DateTimeProvider } from "alepha/datetime";
import { useClient, useInject } from "alepha/react";
import { type FormEvent, useState } from "react";

import type { AdminController } from "../../api/controllers/AdminController.ts";
import { phaseAt } from "../../api/phase.ts";
import { statusOf } from "../statusOf.ts";
import { ShareLinks } from "./ShareLinks.tsx";
import {
  fromLocalInput,
  longDate,
  openNowPatch,
  toLocalInput,
  when,
} from "./time.ts";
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
  const [retention, setRetention] = useState(e.retentionDays);
  const [message, setMessage] = useState("");
  /** A request is on its way: every action waits, so nothing is sent twice. */
  const [busy, setBusy] = useState(false);

  /** Puts the server's settings back in the form, after a save or a reset. */
  const fill = (next: EventView) => {
    setName(next.name);
    setPassword(next.password ?? "");
    setStarts(toLocalInput(next.sessionStartsAt));
    setEnds(toLocalInput(next.sessionEndsAt));
    setReveal(toLocalInput(next.revealAt));
    setRoll(next.defaultRollSize);
    setBirthday(next.birthdayRollSize);
    setExpected(next.expectedGuests);
    setRetention(next.retentionDays);
  };

  const save = async (
    body: NonNullable<Parameters<typeof api.updateEvent>[0]>["body"],
  ) => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const next = await api.updateEvent({ headers: {}, body });
      props.onChange(next);
      fill(next);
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
    expected !== e.expectedGuests ||
    retention !== e.retentionDays;

  const isOpen = e.phase === "open";
  const isRevealed = e.phase === "revealed";
  /** A start still to come: a reveal now would come before it. */
  const startsLater =
    e.sessionStartsAt !== undefined &&
    Date.parse(e.sessionStartsAt) > clock.nowMillis();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const nowMs = clock.nowMillis();
    const nextReveal = fromLocalInput(reveal);
    const revealMs = nextReveal ? Date.parse(nextReveal) : undefined;
    // A save that changes where the party stands says so first: dates in
    // the form open, stop or reveal as surely as the buttons above.
    const next = phaseAt(
      {
        sessionStartsAt: fromLocalInput(starts),
        sessionEndsAt: fromLocalInput(ends),
        revealAt: nextReveal,
      },
      nowMs,
    );
    const change = phaseChange(e.phase, next);
    if (change && !(await ask(change))) return;
    // A retention already over: the hourly job deletes everything.
    if (
      revealMs !== undefined &&
      !e.purged &&
      e.photos > 0 &&
      revealMs + retention * 86_400_000 <= nowMs &&
      !(await ask({
        title: "Effacer l'album ?",
        message: `Avec ${retention} jour(s) de conservation, la date d'effacement est déjà passée : toutes les photos, le zip et les invités seront effacés dans l'heure. Impossible à annuler.`,
        confirmLabel: "Enregistrer et effacer",
        danger: true,
      }))
    ) {
      return;
    }
    await save({
      name,
      // Sent only when changed: an unchanged one needs no new hash.
      ...(password && password !== e.password ? { password } : {}),
      sessionStartsAt: fromLocalInput(starts),
      sessionEndsAt: fromLocalInput(ends),
      revealAt: fromLocalInput(reveal),
      defaultRollSize: roll,
      birthdayRollSize: birthday,
      expectedGuests: expected,
      retentionDays: retention,
    });
  };

  const now = () => clock.nowISOString();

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
            message: e.hasPassword
              ? "Les invités peuvent photographier tout de suite."
              : "La session s'ouvre, mais il n'y a pas encore de mot de passe : personne ne peut entrer avant que tu le choisisses.",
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
    // Revealing ends the session unless it already ended: nobody shoots into
    // a shown album, and an end still to come would follow the reveal.
    const at = now();
    const ended =
      e.sessionEndsAt !== undefined &&
      Date.parse(e.sessionEndsAt) <= clock.nowMillis();
    await save(ended ? { revealAt: at } : { sessionEndsAt: at, revealAt: at });
  };

  const reset = async () => {
    const ok = await ask({
      title: "Tout effacer ?",
      message:
        "Toutes les photos, tous les invités et tous les réglages (nom, mot de passe, dates) sont effacés, et la session s'arrête. Le lien d'invitation actuel ne marchera plus. Impossible à annuler.",
      confirmLabel: "Tout effacer",
      danger: true,
      typeWord: "RESET",
    });
    if (!ok || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const done = await api.reset({ headers: {}, body: { confirm: "RESET" } });
      fill(done.event);
      props.onChange(done.event);
      await props.onReset();
      setMessage(
        `Remis à zéro : ${done.photos} photo(s), ${done.guests} invité(s) et les réglages effacés, session arrêtée. Choisis un mot de passe, puis ouvre la session.`,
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
      <ShareLinks event={e} />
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
          disabled={busy || isRevealed || startsLater || e.photos === 0}
          className="rounded-lg bg-amber-400 py-3 font-bold text-stone-950 disabled:opacity-40"
        >
          {isRevealed
            ? "✨ Album révélé"
            : startsLater
              ? "✨ Révéler (la session n'a pas commencé)"
              : e.photos === 0
                ? "✨ Révéler (aucune photo pour l'instant)"
                : "✨ Révéler maintenant"}
        </button>
        <p className="text-xs text-stone-500">
          Session : {when(e.sessionStartsAt)} → {when(e.sessionEndsAt)} ·
          Révélation : {when(e.revealAt)}
        </p>
      </section>

      <form onSubmit={(ev) => void submit(ev)} className="space-y-4">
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
          text="Début de la session (vide : pas encore ouverte)"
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
        <Label text="Conservation de l'album (jours après la révélation)">
          <input
            className={field}
            type="number"
            min={1}
            max={365}
            value={retention}
            onChange={(v) => setRetention(Number(v.target.value))}
          />
        </Label>
        <p className="text-xs text-stone-500">
          {e.purged && e.purgedAt
            ? `Album effacé le ${longDate(e.purgedAt)} : photos, zip et invités.`
            : e.expiresAt
              ? `Effacement automatique le ${longDate(e.expiresAt)} : photos, zip et invités. Pense à lancer yarn backup:purge sur l'ordinateur.`
              : "L'effacement est calculé à partir de la révélation."}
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
          Efface toutes les photos ({e.photos} aujourd'hui), oublie tous les
          invités et remet tous les réglages par défaut : nom, mot de passe,
          dates, pellicules ; la session s'arrête. Il faudra un nouveau mot de
          passe, un nouveau lien d'invitation, puis rouvrir la session.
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

/** The question a form save asks when its dates change the phase. */
const phaseChange = (from: string, to: string) => {
  if (from === to) return undefined;
  if (from === "revealed") {
    return {
      title: "Cacher l'album ?",
      message:
        "L'album est révélé : avec ces dates, il redevient caché jusqu'à la nouvelle révélation.",
      confirmLabel: "Cacher l'album",
      danger: true,
    };
  }
  if (to === "revealed") {
    return {
      title: "Révéler l'album ?",
      message:
        "Avec cette date, tout le monde voit toutes les photos, tout de suite.",
      confirmLabel: "Enregistrer et révéler",
    };
  }
  if (to === "open") {
    return {
      title: "Ouvrir la session ?",
      message:
        "Avec ces dates, les invités peuvent photographier tout de suite.",
      confirmLabel: "Enregistrer et ouvrir",
    };
  }
  if (from === "open") {
    return {
      title: "Arrêter la session ?",
      message: "Avec ces dates, plus personne ne peut photographier.",
      confirmLabel: "Enregistrer et arrêter",
      danger: true,
    };
  }
  return undefined;
};
