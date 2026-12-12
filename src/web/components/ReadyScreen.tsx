import { useClient } from "alepha/react";
import { type FormEvent, useState } from "react";

import type { GuestController } from "../../api/controllers/GuestController.ts";
import type { GuestState } from "../../api/schemas/guestStateSchema.ts";
import { profileError } from "../profileError.ts";
import { Shell } from "./Shell.tsx";
import { Button } from "./ui/Button.tsx";
import { Field } from "./ui/Field.tsx";
import { LcdCounter } from "./ui/LcdCounter.tsx";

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
    // Before the party and while the roll is at the lab, there is room for
    // the whole install button.
    <Shell installLabel={event.phase === "before" || event.phase === "closed"}>
      <h1 className="font-display text-3xl leading-tight font-extrabold">
        Salut {guest?.firstName} !
      </h1>
      {roll && event.phase !== "revealed" && (
        <div className="mt-8 flex flex-col items-center gap-3 landscape-phone:mt-4">
          <LcdCounter remaining={props.remaining} size={roll.size} large />
          <span
            className="font-display text-xs leading-none font-bold tracking-[0.12em] text-muted-night uppercase"
            aria-hidden="true"
          >
            {props.remaining > 1 ? "poses restantes" : "pose restante"}
          </span>
        </div>
      )}
      <p className="mt-6 text-muted-night landscape-phone:mt-4">
        {event.phase === "before" &&
          `Les photos commencent ${time(event.sessionStartsAt) ?? "bientôt"}.`}
        {event.phase === "open" &&
          (full
            ? "Pellicule terminée ! Elle part au labo, rendez-vous au développement."
            : "Ton appareil photo est prêt.")}
        {event.phase === "closed" &&
          `Ta pellicule est au labo. Développement ${time(event.revealAt) ?? "demain matin"} !`}
        {event.phase === "revealed" && "L'album est développé !"}
      </p>
      {props.pending > 0 && (
        <p className="mt-4 text-sm text-muted-night landscape-phone:mt-2">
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
      <Button
        variant="quiet"
        small
        onClick={() => setOpen(true)}
        className="mt-10 landscape-phone:mt-5"
      >
        Changer mon prénom
      </Button>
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
    <form
      onSubmit={submit}
      className="mt-10 flex flex-col gap-4 text-left landscape-phone:mt-5 landscape-phone:gap-3"
    >
      <Field
        id="newFirstName"
        label="Ton prénom, sous chacune de tes photos"
        autoComplete="given-name"
        maxLength={40}
        enterKeyHint="done"
        value={firstName}
        onChange={(e) => setFirstName(e.target.value)}
      />
      {message && <p className="text-stamp">{message}</p>}
      <Button type="submit" disabled={busy || !firstName.trim()}>
        {busy ? "…" : "Enregistrer"}
      </Button>
    </form>
  );
};
