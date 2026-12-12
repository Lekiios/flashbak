import { useClient } from "alepha/react";
import { type FormEvent, useState } from "react";

import type { GuestController } from "../../api/controllers/GuestController.ts";
import type { GuestState } from "../../api/schemas/guestStateSchema.ts";
import { statusOf } from "../statusOf.ts";
import { Shell } from "./Shell.tsx";
import { Button } from "./ui/Button.tsx";
import { Field } from "./ui/Field.tsx";
import { Wordmark } from "./ui/Wordmark.tsx";

/** The public QR code path: one password field, nothing else (Event access). */
export const LockedScreen = (props: {
  linkError: boolean;
  onUnlocked: (state: GuestState) => void;
}) => {
  const api = useClient<GuestController>();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(
    props.linkError
      ? "Ce lien n'est plus valide. Demande le mot de passe de la soirée."
      : "",
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!password.trim() || busy) return;
    setBusy(true);
    setMessage("");
    try {
      props.onUnlocked(
        await api.unlock({ body: { password: password.trim() } }),
      );
    } catch (error) {
      const status = statusOf(error);
      setMessage(
        status === 429
          ? "Trop d'essais. Réessaie dans quelques minutes."
          : status === 403
            ? "Ce n'est pas le bon mot de passe. Réessaie !"
            : "Pas de réseau ? Réessaie dans un instant.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell>
      <Wordmark size={44} />
      <p className="mt-3 text-muted-night landscape-phone:mt-2">
        L'appareil photo jetable de la soirée
      </p>
      <form
        onSubmit={submit}
        className="mt-10 flex flex-col gap-4 landscape-phone:mt-5 landscape-phone:gap-3"
      >
        <Field
          id="password"
          label="Mot de passe de la soirée"
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="go"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {message && <p className="text-stamp">{message}</p>}
        <Button type="submit" disabled={busy || !password.trim()}>
          {busy ? "…" : "Entrer"}
        </Button>
      </form>
    </Shell>
  );
};
