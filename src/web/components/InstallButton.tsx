import { useInject } from "alepha/react";
import { useState, useSyncExternalStore } from "react";

import { InstallPrompt } from "../InstallPrompt.ts";
import { Button, buttonClass, type Tone } from "./ui/Button.tsx";
import { InstallIcon } from "./ui/icons.tsx";

/**
 * "Installer": puts Flashbak on the home screen (D-007, revised). On
 * Android, Chrome's own dialog; on iPhone, how to do it from the Share menu.
 * Hidden when already installed, or when the browser offers no way.
 *
 * Compact, and only the icon where there is no room for the word: each
 * screen says when the label shows with `labelClass` (hidden by default),
 * usually a container query on the nearest `@container`.
 */
export const InstallButton = (props: {
  className?: string;
  tone?: Tone;
  /** Classes of the label, e.g. "hidden @min-[440px]:inline". */
  labelClass?: string;
}) => {
  const install = useInject(InstallPrompt);
  const way = useSyncExternalStore(
    install.subscribe,
    () => install.way(),
    () => "none" as const,
  );
  const [help, setHelp] = useState(false);

  if (way !== "prompt" && way !== "ios") return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (way === "prompt") void install.prompt();
          else setHelp(true);
        }}
        aria-label="Installer Flashbak"
        className={buttonClass({
          variant: "secondary",
          tone: props.tone,
          printed: true,
          compact: true,
          className: props.className,
        })}
      >
        <InstallIcon size={18} />
        <span className={props.labelClass ?? "hidden"}>Installer</span>
      </button>
      {help && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4"
          onClick={() => setHelp(false)}
        >
          <div
            role="dialog"
            aria-label="Installer Flashbak"
            className="w-full max-w-sm rounded-md border-2 border-line bg-grain-ink p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-left font-text text-muted-night"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="flex items-center gap-2 font-display text-2xl leading-tight font-extrabold text-paper">
              <InstallIcon className="text-cerise" />
              Flashbak sur ton écran d'accueil
            </h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
              <li>
                Touche <strong className="text-paper">Partager</strong> (le
                carré avec la flèche) en bas de Safari.
              </li>
              <li>
                Choisis{" "}
                <strong className="text-paper">Sur l'écran d'accueil</strong>,
                puis <strong className="text-paper">Ajouter</strong>.
              </li>
            </ol>
            <Button onClick={() => setHelp(false)} className="mt-5 w-full">
              OK
            </Button>
          </div>
        </div>
      )}
    </>
  );
};
