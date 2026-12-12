import { $hook } from "alepha";

/** Chrome's install event (Android, desktop): not in the DOM typings yet. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** How this phone can put Flashbak on its home screen. */
export type InstallWay =
  /** Already opened from the home screen: nothing to offer. */
  | "installed"
  /** Chrome handed its install prompt: one tap. */
  | "prompt"
  /** iPhone / iPad: by hand, Share → "Sur l'écran d'accueil". */
  | "ios"
  /** Neither (Firefox, or Chrome has not decided yet). */
  | "none";

/**
 * Keeps Chrome's install prompt (D-007, revised: offered at any time). The
 * event fires once per page load, possibly before the guest page is loaded,
 * so it is caught at start and held here until the guest taps "Installer".
 */
export class InstallPrompt {
  protected deferred?: BeforeInstallPromptEvent;
  protected installed = false;
  protected listeners = new Set<() => void>();

  protected readonly onStart = $hook({
    on: "start",
    handler: () => {
      if (typeof window === "undefined") return;
      window.addEventListener("beforeinstallprompt", (event) => {
        // Our own button instead of Chrome's mini-infobar.
        event.preventDefault();
        this.deferred = event as BeforeInstallPromptEvent;
        this.emit();
      });
      window.addEventListener("appinstalled", () => {
        this.deferred = undefined;
        this.installed = true;
        this.emit();
      });
    },
  });

  protected emit() {
    for (const listener of this.listeners) listener();
  }

  /** Opened from the home screen, not in a browser tab. */
  public standalone(): boolean {
    if (typeof window === "undefined") return false;
    return (
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as { standalone?: boolean }).standalone === true
    );
  }

  public ios(): boolean {
    return (
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      // iPadOS says it is a Mac.
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
    );
  }

  public way(): InstallWay {
    if (typeof window === "undefined") return "none";
    if (this.installed || this.standalone()) return "installed";
    if (this.deferred) return "prompt";
    return this.ios() ? "ios" : "none";
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Chrome's own dialog; the prompt can be used once, then it is gone. */
  public async prompt(): Promise<void> {
    const event = this.deferred;
    if (!event) return;
    this.deferred = undefined;
    this.emit();
    await event.prompt();
    await event.userChoice.catch(() => undefined);
  }
}
