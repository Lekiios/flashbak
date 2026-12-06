import { DateTimeProvider } from "alepha/datetime";
import { useClient, useInject } from "alepha/react";
import { useState } from "react";

import type { AdminController } from "../../api/controllers/AdminController.ts";
import { ago } from "./time.ts";
import type { GuestView } from "./types.ts";
import { useConfirm } from "./useConfirm.tsx";

/** The most poses a roll can have (the API refuses more). */
const MAX_ROLL = 50;

/** Who takes part, live: shots taken and left, last shot (Q21), and the controls (Q20, Q23). */
export const GuestsTab = (props: {
  guests: GuestView[];
  onChange: (guests: GuestView[]) => void;
}) => {
  const api = useClient<AdminController>();
  const { ask, dialog } = useConfirm();
  const now = useInject(DateTimeProvider).nowMillis();
  /** The guest whose change is on its way: their buttons wait for it. */
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState("");
  const update = async (
    id: string,
    body: NonNullable<Parameters<typeof api.updateGuest>[0]>["body"],
  ) => {
    if (busy) return;
    setBusy(id);
    setError("");
    try {
      const res = await api.updateGuest({ headers: {}, params: { id }, body });
      props.onChange(res.guests);
    } catch {
      setError("Pas enregistré : vérifie le réseau et réessaie.");
    } finally {
      setBusy(undefined);
    }
  };

  if (props.guests.length === 0) {
    return (
      <p className="text-center text-stone-400">
        Personne encore. Les invités apparaissent dès qu'ils ouvrent le lien.
      </p>
    );
  }

  return (
    <>
      {dialog}
      {error && (
        <p className="mb-3 rounded-lg bg-red-950 p-3 text-sm text-red-200">
          {error}
        </p>
      )}
      <ul className="space-y-3">
        {props.guests.map((g) => (
          <li
            key={g.id}
            className={`rounded-xl p-4 ${g.blocked ? "bg-red-950/60" : "bg-stone-900"}`}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-lg font-bold">
                {g.isBirthday && "🎂 "}
                {g.firstName ?? <em className="text-stone-500">sans prénom</em>}
                {g.blocked && (
                  <span className="ml-2 text-sm text-red-400">bloqué</span>
                )}
              </span>
              <span className="tabular-nums text-amber-400">
                {g.used}/{g.size}
              </span>
            </div>
            <p className="mt-1 text-sm text-stone-400">
              {g.remaining} restante{g.remaining > 1 ? "s" : ""} ·{" "}
              {ago(now, g.lastShotAt)}
              {g.rollSize !== undefined && " · pellicule perso"}
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-sm [&>button:disabled]:opacity-40">
              <button
                type="button"
                onClick={() => void update(g.id, { isBirthday: !g.isBirthday })}
                disabled={busy === g.id}
                className="rounded-lg bg-stone-800 px-3 py-2"
              >
                {g.isBirthday ? "Plus anniversaire" : "🎂 Anniversaire"}
              </button>
              <button
                type="button"
                onClick={() => void update(g.id, { rollSize: g.size + 1 })}
                disabled={busy === g.id || g.size >= MAX_ROLL}
                className="rounded-lg bg-stone-800 px-3 py-2"
                aria-label="Une pose de plus"
              >
                +1 pose
              </button>
              <button
                type="button"
                onClick={() => void update(g.id, { rollSize: g.size - 1 })}
                // Shots already taken cannot be taken back; 1 is the least.
                disabled={busy === g.id || g.size <= Math.max(1, g.used)}
                className="rounded-lg bg-stone-800 px-3 py-2"
                aria-label="Une pose de moins"
              >
                −1
              </button>
              {g.rollSize !== undefined && (
                <button
                  type="button"
                  onClick={() => void update(g.id, { rollSize: null })}
                  disabled={busy === g.id}
                  className="rounded-lg bg-stone-800 px-3 py-2"
                >
                  Pellicule normale
                </button>
              )}
              <button
                type="button"
                disabled={busy === g.id}
                onClick={async () => {
                  const ok =
                    g.blocked ||
                    (await ask({
                      title: `Bloquer ${g.firstName ?? "cet appareil"} ?`,
                      message: "Il ne pourra plus photographier.",
                      confirmLabel: "Bloquer",
                      danger: true,
                    }));
                  if (ok) await update(g.id, { blocked: !g.blocked });
                }}
                className={`rounded-lg px-3 py-2 ${g.blocked ? "bg-stone-800" : "bg-red-900/70 text-red-200"}`}
              >
                {g.blocked ? "Débloquer" : "Bloquer"}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
};
