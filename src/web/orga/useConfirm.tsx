import { useCallback, useState } from "react";

import { Button } from "../components/ui/Button.tsx";
import { inputClass } from "../components/ui/Field.tsx";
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={pending.title}
    >
      <form
        className="w-full max-w-sm space-y-4 rounded-md border-2 border-line bg-grain-ink p-5 text-left font-text text-paper"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) close(true);
        }}
      >
        <h2 className="font-display text-xl leading-tight font-extrabold">
          {pending.title}
        </h2>
        {pending.message && (
          <p className="text-sm leading-relaxed text-muted-night">
            {pending.message}
          </p>
        )}
        {pending.typeWord && (
          // oxlint-disable-next-line jsx-a11y/label-has-associated-control -- the control is the child
          <label className="block space-y-2 text-sm text-muted-night">
            <span>Tape {pending.typeWord} pour confirmer</span>
            <input
              className={inputClass("uppercase")}
              value={typed}
              autoCapitalize="characters"
              autoComplete="off"
              enterKeyHint="done"
              onChange={(v) => setTyped(v.target.value)}
            />
          </label>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" small onClick={() => close(false)}>
            Annuler
          </Button>
          <Button
            type="submit"
            small
            variant={pending.danger ? "danger" : "primary"}
            disabled={!ready}
          >
            {pending.confirmLabel}
          </Button>
        </div>
      </form>
    </div>
  );

  return { ask, dialog };
};
