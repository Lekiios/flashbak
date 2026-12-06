import { statusOf } from "./statusOf.ts";

/** What to tell the guest when a first name or email is refused (F10). */
export const profileError = (error: unknown, firstName: string): string => {
  const status = statusOf(error);
  if (status === 409) {
    const name = firstName.trim();
    return `Il y a déjà un·e ${name} à la soirée. Ajoute l'initiale de ton nom (ex. ${name} M.).`;
  }
  if (status === 403)
    return "Le prénom ne peut plus changer après la révélation.";
  if (status === 400) return "Vérifie ton email, ou laisse-le vide.";
  return "Pas de réseau ? Réessaie dans un instant.";
};
