import { DateTimeProvider } from "alepha/datetime";
import { useClient, useInject } from "alepha/react";
import { useState } from "react";

import type { AdminController } from "../../api/controllers/AdminController.ts";
import { buttonClass } from "../components/ui/Button.tsx";
import { BlockIcon, CakeIcon } from "../components/ui/icons.tsx";
import { ago } from "./time.ts";
import type { GuestView } from "./types.ts";
import { useConfirm } from "./useConfirm.tsx";

/** The small outlined button of a guest's controls. */
const SECONDARY = buttonClass({
  variant: "secondary",
  small: true,
  className: "px-3",
});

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
      <p className="text-center text-muted-night">
        Personne encore. Les invités apparaissent dès qu'ils ouvrent le lien.
      </p>
    );
  }

  return (
    <>
      {dialog}
      {error && (
        <p className="mb-3 rounded-md border-2 border-line bg-body p-3 text-sm text-stamp">
          {error}
        </p>
      )}
      <ul className="space-y-3">
        {props.guests.map((g) => (
          <li
            key={g.id}
            className={`rounded-md border-2 bg-body p-4 ${g.blocked ? "border-danger" : "border-line"}`}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2 font-display text-xl leading-tight font-extrabold">
                {g.isBirthday && (
                  <CakeIcon
                    size={20}
                    label="Anniversaire"
                    className="shrink-0"
                  />
                )}
                {g.firstName ?? (
                  <em className="font-text text-base font-normal text-muted-night">
                    sans prénom
                  </em>
                )}
                {g.blocked && (
                  <span className="rounded-sm bg-danger px-1.5 py-0.5 font-text text-xs font-bold text-white">
                    bloqué
                  </span>
                )}
              </span>
              <span className="font-display text-lg font-bold tabular-nums">
                {g.used}/{g.size}
              </span>
            </div>
            <p className="mt-1 text-sm text-muted-night">
              {g.remaining} restante{g.remaining > 1 ? "s" : ""} ·{" "}
              {ago(now, g.lastShotAt)}
              {g.rollSize !== undefined && " · pellicule perso"}
            </p>
            {/* As typed, so a typo can be spotted before the album is mailed. */}
            <p className="mt-1 text-sm break-all text-muted-night">
              {g.email ?? <em>pas d'email</em>}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void update(g.id, { isBirthday: !g.isBirthday })}
                disabled={busy === g.id}
                className={SECONDARY}
              >
                {!g.isBirthday && <CakeIcon size={18} />}
                {g.isBirthday ? "Plus anniversaire" : "Anniversaire"}
              </button>
              <button
                type="button"
                onClick={() => void update(g.id, { rollSize: g.size + 1 })}
                disabled={busy === g.id || g.size >= MAX_ROLL}
                className={SECONDARY}
                aria-label="Une pose de plus"
              >
                +1 pose
              </button>
              <button
                type="button"
                onClick={() => void update(g.id, { rollSize: g.size - 1 })}
                // Shots already taken cannot be taken back; 1 is the least.
                disabled={busy === g.id || g.size <= Math.max(1, g.used)}
                className={SECONDARY}
                aria-label="Une pose de moins"
              >
                −1
              </button>
              {g.rollSize !== undefined && (
                <button
                  type="button"
                  onClick={() => void update(g.id, { rollSize: null })}
                  disabled={busy === g.id}
                  className={SECONDARY}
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
                className={
                  g.blocked
                    ? SECONDARY
                    : buttonClass({
                        variant: "danger-outline",
                        small: true,
                        className: "px-3",
                      })
                }
              >
                {!g.blocked && <BlockIcon size={18} className="text-danger" />}
                {g.blocked ? "Débloquer" : "Bloquer"}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
};
