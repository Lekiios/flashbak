import type { GuestState } from "../../api/schemas/guestStateSchema.ts";
import { Shell } from "./Shell.tsx";

const time = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString("fr-FR", {
        weekday: "long",
        hour: "2-digit",
        minute: "2-digit",
      })
    : undefined;

/** Placeholder until the camera screen (Q10): greets the guest, shows the phase. */
export const ReadyScreen = (props: { state: GuestState }) => {
  const { event, guest } = props.state;
  return (
    <Shell>
      <h1 className="text-2xl font-bold">Salut {guest?.firstName} !</h1>
      <p className="mt-4 text-stone-300">
        {event.phase === "before" &&
          `Les photos commencent ${time(event.sessionStartsAt) ?? "bientôt"}.`}
        {event.phase === "open" && "Ton appareil arrive ici très bientôt. 📷"}
        {event.phase === "closed" &&
          "Ta pellicule est au labo. Développement demain matin !"}
        {event.phase === "revealed" && "L'album est développé !"}
      </p>
    </Shell>
  );
};
