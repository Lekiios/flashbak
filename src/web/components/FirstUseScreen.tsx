import { useClient } from "alepha/react";
import { type FormEvent, useState } from "react";

import type { GuestController } from "../../api/controllers/GuestController.ts";
import type { GuestState } from "../../api/schemas/guestStateSchema.ts";
import { profileError } from "../profileError.ts";
import { Shell } from "./Shell.tsx";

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
      <h1 className="text-2xl font-bold">Avant la première photo</h1>
      <form onSubmit={submit} className="mt-8 flex flex-col gap-4 text-left">
        <label className="text-sm text-stone-300" htmlFor="firstName">
          Ton prénom
        </label>
        <input
          id="firstName"
          autoComplete="given-name"
          maxLength={40}
          enterKeyHint="next"
          value={firstName}
          onChange={(e) => setFirstName(e.target.value)}
          className="rounded-xl bg-stone-800 px-4 py-4 text-lg outline-none ring-amber-400 focus:ring-2"
        />
        <label className="mt-2 text-sm text-stone-300" htmlFor="email">
          Ton email{" "}
          <span className="text-stone-500">
            (facultatif, pour recevoir l'album)
          </span>
        </label>
        <input
          id="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          enterKeyHint="go"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="rounded-xl bg-stone-800 px-4 py-4 text-lg outline-none ring-amber-400 focus:ring-2"
        />
        <p className="mt-2 rounded-xl bg-stone-900 p-4 text-sm leading-relaxed text-stone-300">
          📷 Pas d'aperçu : tes photos partent au labo. Demain matin, elles
          seront partagées avec tous les invités de la soirée, avec ton prénom
          sous chacune.
        </p>
        <p className="text-sm text-stone-400">
          Ensuite, ton navigateur te demandera la caméra : appuie sur{" "}
          <strong>Autoriser</strong>.
        </p>
        {message && <p className="text-amber-300">{message}</p>}
        <button
          type="submit"
          disabled={busy || !firstName.trim()}
          className="mt-2 rounded-xl bg-amber-400 py-4 text-lg font-bold text-stone-950 disabled:opacity-40"
        >
          {busy ? "…" : "C'est parti"}
        </button>
      </form>
    </Shell>
  );
};
