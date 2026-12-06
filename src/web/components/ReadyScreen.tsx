import { useClient } from "alepha/react";
import { type FormEvent, useState } from "react";

import type { GuestController } from "../../api/controllers/GuestController.ts";
import type { GuestState } from "../../api/schemas/guestStateSchema.ts";
import { profileError } from "../profileError.ts";
import { Shell } from "./Shell.tsx";

const time = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString("fr-FR", {
        weekday: "long",
        hour: "2-digit",
        minute: "2-digit",
      })
    : undefined;

/**
 * Until the camera screen (Q10): greets the guest, shows the phase and what is
 * left on the roll, and lets the name change until the reveal (F10).
 */
export const ReadyScreen = (props: {
  state: GuestState;
  /** Shots left, counting those still on their way to the server. */
  remaining: number;
  pending: number;
  onChange: (state: GuestState) => void;
}) => {
  const { event, guest } = props.state;
  const roll = guest?.roll;
  const full = props.remaining === 0;

  return (
    <Shell>
      <h1 className="text-2xl font-bold">Salut {guest?.firstName} !</h1>
      {roll && event.phase !== "revealed" && (
        <p className="mt-6 text-5xl font-bold tabular-nums text-amber-400">
          {props.remaining}
          <span className="block text-base font-normal text-stone-400">
            {props.remaining > 1 ? "poses restantes" : "pose restante"} sur{" "}
            {roll.size}
          </span>
        </p>
      )}
      <p className="mt-4 text-stone-300">
        {event.phase === "before" &&
          `Les photos commencent ${time(event.sessionStartsAt) ?? "bientôt"}.`}
        {event.phase === "open" &&
          (full
            ? "Pellicule terminée ! Elle part au labo, rendez-vous au développement."
            : "Ton appareil photo est prêt. 📷")}
        {event.phase === "closed" &&
          `Ta pellicule est au labo. Développement ${time(event.revealAt) ?? "demain matin"} !`}
        {event.phase === "revealed" && "L'album est développé !"}
      </p>
      {props.pending > 0 && (
        <p className="mt-4 text-sm text-stone-400">
          {props.pending} photo{props.pending > 1 ? "s" : ""} en route vers le
          labo… Si tu fermes la page, rien n'est perdu : rouvre-la plus tard
          pour finir l'envoi.
        </p>
      )}
      {event.phase !== "revealed" && (
        <NameChange
          current={guest?.firstName ?? ""}
          email={guest?.email ?? ""}
          onChange={props.onChange}
        />
      )}
    </Shell>
  );
};

/** The name credits every photo of this phone, so a change shows on all of them. */
const NameChange = (props: {
  current: string;
  email: string;
  onChange: (state: GuestState) => void;
}) => {
  const api = useClient<GuestController>();
  const [open, setOpen] = useState(false);
  const [firstName, setFirstName] = useState(props.current);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-10 text-sm text-stone-500 underline"
      >
        Changer mon prénom
      </button>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!firstName.trim() || busy) return;
    setBusy(true);
    setMessage("");
    try {
      // The profile call sets both, so the email is sent back unchanged.
      props.onChange(
        await api.updateProfile({
          body: { firstName: firstName.trim(), email: props.email },
        }),
      );
      setOpen(false);
    } catch (error) {
      setMessage(profileError(error, firstName));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-10 flex flex-col gap-3 text-left">
      <label className="text-sm text-stone-300" htmlFor="newFirstName">
        Ton prénom, sous chacune de tes photos
      </label>
      <input
        id="newFirstName"
        autoComplete="given-name"
        maxLength={40}
        enterKeyHint="done"
        value={firstName}
        onChange={(e) => setFirstName(e.target.value)}
        className="rounded-xl bg-stone-800 px-4 py-4 text-lg outline-none ring-amber-400 focus:ring-2"
      />
      {message && <p className="text-amber-300">{message}</p>}
      <button
        type="submit"
        disabled={busy || !firstName.trim()}
        className="rounded-xl bg-amber-400 py-4 text-lg font-bold text-stone-950 disabled:opacity-40"
      >
        {busy ? "…" : "Enregistrer"}
      </button>
    </form>
  );
};
