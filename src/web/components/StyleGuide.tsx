import { DateTimeProvider } from "alepha/datetime";
import { useInject } from "alepha/react";
import { type ReactNode, useRef, useState } from "react";

import { CameraSounds } from "../camera/sounds.ts";
import { Shutter } from "./Shutter.tsx";
import { Band } from "./ui/Band.tsx";
import { Button, buttonClass } from "./ui/Button.tsx";
import { Chip } from "./ui/Chip.tsx";
import { DateStamp } from "./ui/DateStamp.tsx";
import { Field } from "./ui/Field.tsx";
import * as icons from "./ui/icons.tsx";
import { LcdCounter } from "./ui/LcdCounter.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Print } from "./ui/Print.tsx";
import { Mark, Wordmark } from "./ui/Wordmark.tsx";
import { WindWheel } from "./WindWheel.tsx";

const colours = [
  ["ink", "#15120F", "bg-ink", "Fond de nuit, texte sur papier"],
  ["body", "#221E1A", "bg-body", "Surfaces la nuit"],
  ["line", "#3A332C", "bg-line", "Bordures la nuit"],
  ["paper", "#FFF6E6", "bg-paper", "Fond du matin"],
  ["print", "#FFFFFF", "bg-print", "Cadres des tirages"],
  ["muted-night", "#CFC4B4", "bg-muted-night", "Texte secondaire la nuit"],
  ["muted-paper", "#5E544A", "bg-muted-paper", "Texte secondaire le matin"],
  ["cerise", "#FF3D7F", "bg-cerise", "La couleur de la marque"],
  ["stamp", "#FF8A1F", "bg-stamp", "LCD, dateur, hors ligne"],
  ["ok", "#2FD68E", "bg-ok", "« au labo ✓ » seulement"],
  ["danger", "#D7262E", "bg-danger", "Organisateur : bloquer, effacer"],
] as const;

const Section = (props: { title: string; children: ReactNode }) => (
  <section className="space-y-4">
    <h2 className="font-display text-2xl font-extrabold uppercase">
      {props.title}
    </h2>
    {props.children}
  </section>
);

/**
 * The style guide (dev only, /styleguide): the brand system of D-013 as
 * built, night half then morning half.
 */
const StyleGuide = () => {
  const sounds = useRef(new CameraSounds()).current;
  const [wound, setWound] = useState(false);
  const [who, setWho] = useState<string>();
  const now = new Date(useInject(DateTimeProvider).nowMillis());

  return (
    <main className="min-h-dvh font-text">
      <div className="space-y-10 bg-grain-ink px-5 pt-10 pb-12 text-paper">
        <header className="space-y-2">
          <Wordmark size={36} />
          <p className="text-muted-night">
            Style guide (développement seulement) · D-013
          </p>
        </header>

        <Section title="Couleurs">
          <ul className="grid grid-cols-2 gap-3">
            {colours.map(([name, hex, bg, use]) => (
              <li key={name} className="flex items-center gap-3">
                <span
                  className={`h-12 w-12 shrink-0 rounded-md border-2 border-line ${bg}`}
                />
                <span className="text-sm leading-tight">
                  <strong>{name}</strong>
                  <br />
                  <span className="text-muted-night">
                    {hex} · {use}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Typo">
          <p className="font-display text-4xl leading-none font-extrabold uppercase">
            Bricolage 800
          </p>
          <p className="font-display text-sm font-bold tracking-[0.1em] uppercase">
            Bricolage 700 · 15 poses · flash inclus
          </p>
          <p>DM Sans 400 : ton appareil photo est prêt, à ce soir !</p>
          <p className="font-medium">DM Sans 500 : Photo n°8 au labo</p>
          <p className="font-bold">DM Sans 700 : Révéler maintenant</p>
          <p className="font-lcd text-2xl text-stamp">07 26 12 13 23:41</p>
          <p className="font-hand text-4xl font-semibold">Léa · 23h41</p>
        </Section>

        <Section title="Marque et icônes">
          <div className="flex items-center gap-4 rounded-md bg-paper p-4 text-ink">
            <Mark size={64} />
            <Mark size={48} />
            <Mark size={24} />
            <Wordmark size={28} />
          </div>
          <ul className="grid grid-cols-5 gap-4">
            {Object.entries(icons).map(([name, Icon]) => (
              <li
                key={name}
                className="flex flex-col items-center gap-1 text-[10px] text-muted-night"
              >
                <Icon className="text-paper" />
                {name.replace("Icon", "")}
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Bande">
          <div className="-mx-5">
            <Band className="flex items-end justify-between px-5 pt-4 pb-3">
              <div className="flex flex-col gap-1">
                <Wordmark size={30} />
                <span className="font-display text-xs font-bold tracking-[0.12em] uppercase">
                  15 poses · flash inclus
                </span>
              </div>
            </Band>
          </div>
        </Section>

        <Section title="Boutons (nuit)">
          <div className="flex flex-col gap-3">
            <Button>C'est parti</Button>
            <Button variant="secondary">Recharger la page</Button>
            <Button variant="quiet">Changer mon prénom</Button>
            <Button printed>Ouvrir l'appareil</Button>
            <Button disabled>Entrer (désactivé)</Button>
            <div className="flex gap-2">
              <Button small>
                <icons.CopyIcon size={18} />
                Copier
              </Button>
              <Button small variant="secondary">
                <icons.InstallIcon size={18} />
                Installer
              </Button>
            </div>
          </div>
        </Section>

        <Section title="Champ et note">
          <Field id="sg-name" label="Ton prénom" placeholder="Léa" />
          <Field
            id="sg-email"
            label="Ton email"
            hint="(facultatif, pour recevoir l'album)"
            type="email"
          />
          <Notice icon={<icons.CameraIcon size={20} />}>
            Pas d'aperçu : tes photos partent au labo. Demain matin, elles
            seront partagées avec tous les invités.
          </Notice>
        </Section>

        <Section title="Compteur et dateur">
          <div className="flex items-center gap-4">
            <LcdCounter remaining={7} size={15} />
            <LcdCounter remaining={12} size={20} large />
          </div>
          <div className="relative h-24 rounded-[14px] border-4 border-black bg-[#2a1e2e]">
            <DateStamp at={now} className="absolute bottom-2 left-3" />
          </div>
        </Section>

        <Section title="Déclencheur et molette">
          <div className="flex items-end justify-around">
            <Shutter
              disabled={false}
              onPrime={() => undefined}
              onShoot={() => setWound(false)}
              onRelease={() => undefined}
            />
            <Shutter
              disabled
              onPrime={() => undefined}
              onShoot={() => undefined}
              onRelease={() => undefined}
            />
            <WindWheel
              wound={wound}
              sounds={sounds}
              onWound={() => setWound(true)}
            />
          </div>
        </Section>
      </div>

      <div className="space-y-10 bg-grain-paper px-5 pt-10 pb-16 text-ink">
        <Section title="Le matin">
          <div className="flex flex-wrap gap-2">
            {["Tous · 42", "Léa · 15", "Hugo · 12"].map((name) => (
              <Chip
                key={name}
                active={(who ?? "Tous · 42") === name}
                onClick={() => setWho(name)}
              >
                {name}
              </Chip>
            ))}
          </div>
          <div className="flex flex-col gap-3">
            <Button tone="morning">
              <icons.DownloadIcon size={20} />
              Télécharger
            </Button>
            <Button tone="morning" variant="secondary">
              Tout télécharger · zip 42 Mo
            </Button>
            <Button tone="morning" variant="quiet">
              Voir l'album en ligne
            </Button>
            <div className="flex gap-2">
              <button
                type="button"
                aria-label="Photo précédente"
                className={buttonClass({
                  tone: "morning",
                  variant: "secondary",
                  className: "w-14 px-0",
                })}
              >
                <icons.ChevronLeftIcon />
              </button>
              <button
                type="button"
                aria-label="Fermer"
                className={buttonClass({
                  tone: "morning",
                  variant: "secondary",
                  className: "w-14 px-0",
                })}
              >
                <icons.CloseIcon />
              </button>
            </div>
          </div>
          <Notice tone="morning">
            2 photos de ton téléphone arrivent encore : garde la page ouverte
            avec du réseau.
          </Notice>
        </Section>

        <Section title="Tirages">
          <Print
            className="mx-auto mb-8 w-72 -rotate-2"
            caption={
              <>
                <span className="text-4xl leading-none font-semibold">Léa</span>
                <span className="text-2xl font-semibold text-muted-paper">
                  23h41
                </span>
              </>
            }
          >
            <div className="aspect-[3/4] bg-[linear-gradient(160deg,#5a4250,#2a1e2e)]" />
            <DateStamp at={now} className="absolute right-2 bottom-1.5" />
          </Print>
          <ul className="grid grid-cols-3 gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i}>
                <Print thin>
                  <div
                    className="aspect-[3/4]"
                    style={{
                      background: `linear-gradient(${40 * i}deg,#5a4250,#2a1e2e)`,
                    }}
                  />
                </Print>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </main>
  );
};

export default StyleGuide;
