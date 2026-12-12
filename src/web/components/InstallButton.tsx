import { useInject } from "alepha/react";
import { useState, useSyncExternalStore } from "react";

import { InstallPrompt } from "../InstallPrompt.ts";
import { buttonClass } from "./ui/Button.tsx";
import { InstallIcon } from "./ui/icons.tsx";

/**
 * "Installer": puts Flashbak on the home screen (D-007, revised). On
 * Android, Chrome's own dialog; on iPhone, how to do it from the Share menu.
 * Hidden when already installed, or when the browser offers no way.
 */
export const InstallButton = (props: { className?: string }) => {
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
        className={buttonClass({
          variant: "secondary",
          printed: true,
          small: true,
          className: `px-3 ${props.className ?? ""}`,
        })}
      >
        <InstallIcon size={18} />
        Installer
      </button>
      {help && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4"
          onClick={() => setHelp(false)}
        >
          <div
            role="dialog"
            aria-label="Installer Flashbak"
            className="w-full max-w-sm rounded-2xl bg-stone-900 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-left text-stone-200"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-stone-100">
              Flashbak sur ton écran d'accueil
            </h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
              <li>
                Touche <strong>Partager</strong> (le carré avec la flèche ⬆️) en
                bas de Safari.
              </li>
              <li>
                Choisis <strong>Sur l'écran d'accueil</strong>, puis{" "}
                <strong>Ajouter</strong>.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setHelp(false)}
              className="mt-5 w-full rounded-xl bg-amber-400 py-3 font-bold text-stone-950"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </>
  );
};
