import { useClient } from "alepha/react";
import { type FormEvent, useState } from "react";

import type { GuestController } from "../../api/controllers/GuestController.ts";
import type { GuestState } from "../../api/schemas/guestStateSchema.ts";
import { profileError } from "../profileError.ts";
import { Shell } from "./Shell.tsx";
import { Button } from "./ui/Button.tsx";
import { Field } from "./ui/Field.tsx";
import { CameraIcon } from "./ui/icons.tsx";
import { Notice } from "./ui/Notice.tsx";

/** First use only (F1, F10, Privacy): a first name, an optional email, the notice. */
export const FirstUseScreen = (props: {
  onDone: (state: GuestState) => void;
}) => {
  const api = useClient<GuestController>();
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!firstName.trim() || busy) return;
    setBusy(true);
    setMessage("");
    try {
      props.onDone(
        await api.updateProfile({
          body: { firstName: firstName.trim(), email: email.trim() },
        }),
      );
    } catch (error) {
      setMessage(profileError(error, firstName));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell>
      <h1 className="font-display text-3xl leading-tight font-extrabold">
        Avant la première photo
      </h1>
      <form
        onSubmit={submit}
        className="mt-8 flex flex-col gap-5 text-left landscape-phone:mt-4 landscape-phone:gap-3"
      >
        <Field
          id="firstName"
          label="Ton prénom"
          autoComplete="given-name"
          maxLength={40}
          enterKeyHint="next"
          value={firstName}
          onChange={(e) => setFirstName(e.target.value)}
        />
        <Field
          id="email"
          label="Ton email"
          hint="(facultatif, pour recevoir l'album)"
          type="email"
          inputMode="email"
          autoComplete="email"
          enterKeyHint="go"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Notice icon={<CameraIcon size={20} />}>
          Pas d'aperçu : tes photos partent au labo. Demain matin, elles seront
          partagées avec tous les invités de la soirée, avec ton prénom sous
          chacune.
        </Notice>
        <p className="text-sm text-muted-night">
          Ensuite, ton navigateur te demandera la caméra : appuie sur{" "}
          <strong className="text-paper">Autoriser</strong>.
        </p>
        {message && <p className="text-stamp">{message}</p>}
        <Button type="submit" disabled={busy || !firstName.trim()}>
          {busy ? "…" : "C'est parti"}
        </Button>
      </form>
    </Shell>
  );
};
