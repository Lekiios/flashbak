import { useClient } from "alepha/react";
import { useEffect, useState } from "react";

import type { AdminController } from "../../api/controllers/AdminController.ts";
import type { EventView } from "./types.ts";

/** How long between two looks at a zip being built. */
const ZIP_POLL_MS = 4_000;

const megabytes = (bytes: number) =>
  `${Math.max(1, Math.round(bytes / 1_000_000))} Mo`;

/**
 * The two links the organizer hands out: the invitation (which opens the
 * album after the reveal) and, once built, the whole album as a zip. The
 * password travels in the fragment (#k=…), which the browser never sends.
 */
export const ShareLinks = (props: { event: EventView }) => {
  const e = props.event;
  const key = e.password ? `#k=${encodeURIComponent(e.password)}` : undefined;
  const revealed = e.phase === "revealed";

  return (
    <section className="space-y-4 rounded-xl border border-amber-400/40 p-4">
      <h2 className="text-sm font-bold text-amber-400 uppercase">
        Liens à partager
      </h2>
      {key ? (
        <>
          <LinkRow
            title="Invitation"
            note={
              revealed
                ? "Ouvre maintenant l'album."
                : "Pour photographier ; ouvrira l'album après la révélation."
            }
            url={`${location.origin}/${key}`}
            shareTitle={e.name}
          />
          <ZipLink
            revealed={revealed}
            url={`${location.origin}/zip${key}`}
            name={e.name}
          />
        </>
      ) : (
        <p className="text-sm text-stone-300">
          {e.hasPassword
            ? "Le mot de passe a été défini avant que la console le garde lisible : retape-le une fois dans Réglages ci-dessous et enregistre, les liens apparaîtront ici."
            : "Choisis le mot de passe de l'invitation dans Réglages ci-dessous : les liens apparaîtront ici."}
        </p>
      )}
    </section>
  );
};

const ZipLink = (props: { revealed: boolean; url: string; name: string }) => {
  const api = useClient<AdminController>();
  const [status, setStatus] = useState<{
    ready: boolean;
    size?: number;
    photos: number;
  }>();

  useEffect(() => {
    if (!props.revealed) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const look = async () => {
      try {
        const next = await api.orgaZipStatus({ headers: {} });
        if (stopped) return;
        setStatus(next);
        if (next.ready) return;
      } catch {
        // Network blip: look again below.
      }
      if (!stopped) timer = setTimeout(() => void look(), ZIP_POLL_MS);
    };
    void look();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [api, props.revealed]);

  if (!props.revealed) {
    return (
      <Row title="Zip de l'album">
        <p className="text-sm text-stone-500">
          Disponible après la révélation.
        </p>
      </Row>
    );
  }
  if (!status?.ready) {
    return (
      <Row title="Zip de l'album">
        <p className="animate-pulse text-sm text-stone-400">
          Préparation du zip
          {status ? ` (${status.photos} photos)` : ""}…
        </p>
      </Row>
    );
  }
  return (
    <LinkRow
      title="Zip de l'album"
      note={`${status.photos} photos, ${megabytes(status.size ?? 0)} : tout en un téléchargement.`}
      url={props.url}
      shareTitle={`${props.name} : l'album en zip`}
    />
  );
};

const Row = (props: { title: string; children: React.ReactNode }) => (
  <div className="space-y-1">
    <h3 className="font-bold">{props.title}</h3>
    {props.children}
  </div>
);

/** A link shown in full, with copy and (on phones) the share sheet. */
const LinkRow = (props: {
  title: string;
  note: string;
  url: string;
  shareTitle: string;
}) => {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(props.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2_000);
  };

  const share = async () => {
    await navigator
      .share({ title: props.shareTitle, url: props.url })
      // Closing the share sheet rejects: nothing to report.
      .catch(() => undefined);
  };

  return (
    <Row title={props.title}>
      <p className="text-sm text-stone-400">{props.note}</p>
      <input
        readOnly
        value={props.url}
        aria-label={`Lien : ${props.title}`}
        onFocus={(event) => event.target.select()}
        className="w-full truncate rounded-lg bg-stone-900 px-3 py-2 font-mono text-xs text-stone-300"
      />
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void copy()}
          className="rounded-lg bg-amber-400 py-3 font-bold text-stone-950"
        >
          {copied ? "Copié ✓" : "Copier"}
        </button>
        {"share" in navigator ? (
          <button
            type="button"
            onClick={() => void share()}
            className="rounded-lg bg-stone-800 py-3"
          >
            Partager…
          </button>
        ) : null}
      </div>
    </Row>
  );
};
