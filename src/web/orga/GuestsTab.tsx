import { DateTimeProvider } from "alepha/datetime";
import { useClient, useInject } from "alepha/react";

import type { AdminController } from "../../api/controllers/AdminController.ts";
import { ago } from "./time.ts";
import type { GuestView } from "./types.ts";

/** Who takes part, live: shots taken and left, last shot (Q21), and the controls (Q20, Q23). */
export const GuestsTab = (props: {
  guests: GuestView[];
  onChange: (guests: GuestView[]) => void;
}) => {
  const api = useClient<AdminController>();
  const now = useInject(DateTimeProvider).nowMillis();
  const update = async (
    id: string,
    body: NonNullable<Parameters<typeof api.updateGuest>[0]>["body"],
  ) => {
    const res = await api.updateGuest({ headers: {}, params: { id }, body });
    props.onChange(res.guests);
  };

  if (props.guests.length === 0) {
    return (
      <p className="text-center text-stone-400">
        Personne encore. Les invités apparaissent dès qu'ils ouvrent le lien.
      </p>
    );
  }

  return (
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
          <div className="mt-3 flex flex-wrap gap-2 text-sm">
            <button
              type="button"
              onClick={() => void update(g.id, { isBirthday: !g.isBirthday })}
              className="rounded-lg bg-stone-800 px-3 py-2"
            >
              {g.isBirthday ? "Plus anniversaire" : "🎂 Anniversaire"}
            </button>
            <button
              type="button"
              onClick={() => void update(g.id, { rollSize: g.size + 1 })}
              className="rounded-lg bg-stone-800 px-3 py-2"
              aria-label="Une pose de plus"
            >
              +1 pose
            </button>
            <button
              type="button"
              onClick={() =>
                void update(g.id, { rollSize: Math.max(1, g.size - 1) })
              }
              className="rounded-lg bg-stone-800 px-3 py-2"
              aria-label="Une pose de moins"
            >
              −1
            </button>
            {g.rollSize !== undefined && (
              <button
                type="button"
                onClick={() => void update(g.id, { rollSize: null })}
                className="rounded-lg bg-stone-800 px-3 py-2"
              >
                Pellicule normale
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (
                  g.blocked ||
                  confirm(
                    `Bloquer ${g.firstName ?? "cet appareil"} ? Il ne pourra plus photographier.`,
                  )
                )
                  void update(g.id, { blocked: !g.blocked });
              }}
              className={`rounded-lg px-3 py-2 ${g.blocked ? "bg-stone-800" : "bg-red-900/70 text-red-200"}`}
            >
              {g.blocked ? "Débloquer" : "Bloquer"}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
};
