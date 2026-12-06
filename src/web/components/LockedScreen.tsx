import { useClient } from "alepha/react";
import { type FormEvent, useState } from "react";

import type { GuestController } from "../../api/controllers/GuestController.ts";
import type { GuestState } from "../../api/schemas/guestStateSchema.ts";
import { statusOf } from "../statusOf.ts";
import { Shell } from "./Shell.tsx";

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
      <h1 className="text-3xl font-black tracking-tight">Flashbak</h1>
      <p className="mt-2 text-stone-400">
        L'appareil photo jetable de la soirée
      </p>
      <form onSubmit={submit} className="mt-10 flex flex-col gap-4">
        <label className="text-left text-sm text-stone-300" htmlFor="password">
          Mot de passe de la soirée
        </label>
        <input
          id="password"
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="go"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="rounded-xl bg-stone-800 px-4 py-4 text-lg outline-none ring-amber-400 focus:ring-2"
        />
        {message && <p className="text-amber-300">{message}</p>}
        <button
          type="submit"
          disabled={busy || !password.trim()}
          className="rounded-xl bg-amber-400 py-4 text-lg font-bold text-stone-950 disabled:opacity-40"
        >
          {busy ? "…" : "Entrer"}
        </button>
      </form>
    </Shell>
  );
};
