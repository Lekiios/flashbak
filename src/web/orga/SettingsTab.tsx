import { DateTimeProvider } from "alepha/datetime";
import { useClient, useInject } from "alepha/react";
import { type FormEvent, useState } from "react";

import type { AdminController } from "../../api/controllers/AdminController.ts";
import { fromLocalInput, openNowPatch, toLocalInput, when } from "./time.ts";
import type { EventView } from "./types.ts";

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
  const e = props.event;
  const [name, setName] = useState(e.name);
  const [password, setPassword] = useState("");
  const [starts, setStarts] = useState(toLocalInput(e.sessionStartsAt));
  const [ends, setEnds] = useState(toLocalInput(e.sessionEndsAt));
  const [reveal, setReveal] = useState(toLocalInput(e.revealAt));
  const [roll, setRoll] = useState(e.defaultRollSize);
  const [birthday, setBirthday] = useState(e.birthdayRollSize);
  const [expected, setExpected] = useState(e.expectedGuests);
  const [message, setMessage] = useState("");

  const save = async (
    body: NonNullable<Parameters<typeof api.updateEvent>[0]>["body"],
  ) => {
    setMessage("");
    try {
      const next = await api.updateEvent({ headers: {}, body });
      props.onChange(next);
      setStarts(toLocalInput(next.sessionStartsAt));
      setEnds(toLocalInput(next.sessionEndsAt));
      setReveal(toLocalInput(next.revealAt));
      setPassword("");
      setMessage("Enregistré ✓");
    } catch {
      setMessage("Pas enregistré : vérifie les valeurs et le réseau.");
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save({
      name,
      ...(password ? { password } : {}),
      sessionStartsAt: fromLocalInput(starts),
      sessionEndsAt: fromLocalInput(ends),
      revealAt: fromLocalInput(reveal),
      defaultRollSize: roll,
      birthdayRollSize: birthday,
      expectedGuests: expected,
    });
  };

  const now = () => clock.nowISOString();

  const open = () => {
    const patch = openNowPatch(e, clock.nowMillis());
    if (
      "revealAt" in patch &&
      !confirm("L'album était révélé : il redevient caché. Ouvrir la session ?")
    )
      return;
    void save(patch);
  };

  const reset = async () => {
    const typed = prompt(
      "Tout effacer : toutes les photos et tous les invités. Les réglages restent. Impossible à annuler.\n\nTape RESET pour confirmer.",
    );
    if (typed?.trim() !== "RESET") return;
    setMessage("");
    try {
      const done = await api.reset({ headers: {}, body: { confirm: "RESET" } });
      await props.onReset();
      setMessage(
        `Remis à zéro : ${done.photos} photo(s) et ${done.guests} invité(s) effacés.`,
      );
    } catch {
      setMessage("Pas remis à zéro : vérifie le réseau et réessaie.");
    }
  };

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 gap-2">
        <h2 className="text-sm font-bold text-stone-400 uppercase">
          Tout de suite
        </h2>
        <button
          type="button"
          onClick={open}
          className="rounded-lg bg-stone-800 py-3"
        >
          ▶︎ Ouvrir la session maintenant
        </button>
        <button
          type="button"
          onClick={() => {
            if (
              confirm(
                "Terminer la session ? Plus personne ne pourra photographier.",
              )
            )
              void save({ sessionEndsAt: now() });
          }}
          className="rounded-lg bg-stone-800 py-3"
        >
          ■ Terminer la session maintenant
        </button>
        <button
          type="button"
          onClick={() => {
            if (confirm("Révéler l'album maintenant, pour tout le monde ?"))
              void save({ revealAt: now() });
          }}
          className="rounded-lg bg-amber-400 py-3 font-bold text-stone-950"
        >
          ✨ Révéler maintenant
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
        <Label
          text={`Mot de passe de l'invitation ${e.hasPassword ? "(laisser vide pour le garder)" : "(pas encore défini)"}`}
        >
          <input
            className={field}
            value={password}
            minLength={6}
            autoComplete="off"
            placeholder="lettres, chiffres, tirets"
            onChange={(v) => setPassword(v.target.value)}
          />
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
          className="w-full rounded-lg bg-amber-400 py-3 font-bold text-stone-950"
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
          className="w-full rounded-lg bg-red-900 py-3 font-bold text-red-100"
        >
          Tout effacer…
        </button>
      </section>
    </div>
  );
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
