import { useClient } from "alepha/react";
import { useState } from "react";

import type { AdminController } from "../../api/controllers/AdminController.ts";
import { when } from "./time.ts";
import type { PhotoView } from "./types.ts";
import { useConfirm } from "./useConfirm.tsx";

const src = (id: string, size: "album" | "full") =>
  `/api/admin/photos/${id}/${size}`;

/**
 * Moderation (Q22): the organizer is the only one who sees photos before the
 * reveal. Hide or show one, or remove it for good on request.
 */
export const PhotosTab = (props: {
  photos: PhotoView[];
  onChange: () => Promise<void>;
}) => {
  const api = useClient<AdminController>();
  const { ask, dialog } = useConfirm();
  const [open, setOpen] = useState<PhotoView>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const act = async (run: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await run();
      setOpen(undefined);
      await props.onChange();
    } catch {
      setError("Pas fait : vérifie le réseau et réessaie.");
    } finally {
      setBusy(false);
    }
  };

  const show = (photo?: PhotoView) => {
    setError("");
    setOpen(photo);
  };

  if (props.photos.length === 0) {
    return <p className="text-center text-stone-400">Pas encore de photo.</p>;
  }

  return (
    <>
      {dialog}
      <ul className="grid grid-cols-3 gap-1">
        {props.photos.map((p) => (
          <li key={p.id} className="relative">
            <button
              type="button"
              onClick={() => show(p)}
              className="block w-full"
              aria-label={`Photo de ${p.firstName ?? "?"}`}
            >
              <img
                src={src(p.id, "album")}
                alt=""
                loading="lazy"
                className={`aspect-[3/4] w-full rounded object-cover ${p.hidden ? "opacity-25" : ""}`}
              />
              <span className="absolute inset-x-0 bottom-0 truncate rounded-b bg-black/60 px-1 text-left text-[11px]">
                {p.hidden && "🙈 "}
                {p.firstName ?? "?"}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {open && (
        <div
          className="fixed inset-0 z-20 flex flex-col bg-black/95 p-4"
          role="dialog"
          aria-label="Photo"
        >
          <img
            src={src(open.id, "album")}
            alt=""
            className="min-h-0 flex-1 object-contain"
          />
          <p className="mt-3 text-center text-sm text-stone-300">
            {open.firstName ?? "?"} · photo n°{open.shotNumber} ·{" "}
            {when(open.capturedAt)}
            {open.hidden && " · masquée"}
          </p>
          {error && (
            <p className="mt-2 text-center text-sm text-red-300">{error}</p>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2 [&>button:disabled]:opacity-40">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void act(() =>
                  api.updatePhoto({
                    headers: {},
                    params: { id: open.id },
                    body: { hidden: !open.hidden },
                  }),
                )
              }
              className="rounded-lg bg-stone-800 py-3"
            >
              {open.hidden ? "Afficher dans l'album" : "🙈 Masquer"}
            </button>
            <a
              href={src(open.id, "full")}
              download={`flashbak-${open.firstName ?? "photo"}-${open.shotNumber}.jpg`}
              className="rounded-lg bg-stone-800 py-3 text-center"
            >
              Télécharger
            </a>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                const ok = await ask({
                  title: "Supprimer cette photo ?",
                  message:
                    "Elle est effacée pour de bon et ne pourra pas revenir.",
                  confirmLabel: "Supprimer",
                  danger: true,
                });
                if (ok)
                  await act(() =>
                    api.deletePhoto({ headers: {}, params: { id: open.id } }),
                  );
              }}
              className="rounded-lg bg-red-900/70 py-3 text-red-200"
            >
              Supprimer
            </button>
            <button
              type="button"
              onClick={() => show(undefined)}
              className="rounded-lg bg-amber-400 py-3 font-bold text-stone-950"
            >
              Fermer
            </button>
          </div>
        </div>
      )}
    </>
  );
};
