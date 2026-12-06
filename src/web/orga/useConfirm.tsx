import { useCallback, useState } from "react";

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel: string;
  /** Red button, for what cannot be undone. */
  danger?: boolean;
  /** A word to type before the button works, e.g. RESET. */
  typeWord?: string;
}

interface Pending extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

/**
 * An in-page confirmation instead of the browser's confirm() and prompt():
 * phones may silence those after a few, and prompt() leaves the keyboard up.
 * `ask()` resolves true or false; render `dialog` once in the component.
 */
export const useConfirm = () => {
  const [pending, setPending] = useState<Pending>();
  const [typed, setTyped] = useState("");

  const ask = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setTyped("");
        setPending({ ...options, resolve });
      }),
    [],
  );

  const close = (ok: boolean) => {
    // Drops the keyboard on phones before the dialog goes away.
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    pending?.resolve(ok);
    setPending(undefined);
  };

  const ready =
    !pending?.typeWord || typed.trim().toUpperCase() === pending.typeWord;

  const dialog = pending && (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={pending.title}
    >
      <form
        className="w-full max-w-sm space-y-4 rounded-2xl bg-stone-900 p-5 text-stone-100"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) close(true);
        }}
      >
        <h2 className="text-lg font-bold">{pending.title}</h2>
        {pending.message && (
          <p className="text-sm text-stone-300">{pending.message}</p>
        )}
        {pending.typeWord && (
          // oxlint-disable-next-line jsx-a11y/label-has-associated-control -- the control is the child
          <label className="block space-y-1 text-sm text-stone-300">
            <span>Tape {pending.typeWord} pour confirmer</span>
            <input
              className="w-full rounded-lg bg-stone-800 px-3 py-3 text-base uppercase outline-none ring-amber-400 focus:ring-2"
              value={typed}
              autoCapitalize="characters"
              autoComplete="off"
              enterKeyHint="done"
              onChange={(v) => setTyped(v.target.value)}
            />
          </label>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => close(false)}
            className="rounded-lg bg-stone-800 py-3"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={!ready}
            className={`rounded-lg py-3 font-bold disabled:opacity-40 ${
              pending.danger
                ? "bg-red-700 text-red-50"
                : "bg-amber-400 text-stone-950"
            }`}
          >
            {pending.confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );

  return { ask, dialog };
};
