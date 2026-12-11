import type { PendingShot } from "./ShotQueue.ts";

/** Where shots wait for the lab: read, add, remove. */
export interface ShotStore {
  all(): Promise<PendingShot[]>;
  put(shot: PendingShot): Promise<void>;
  delete(clientId: string): Promise<void>;
}

/** Shared with the service worker (public/sync-worker.js): keep the names in step. */
export const DB_NAME = "flashbak";
export const STORE = "shots";

const request = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: "clientId" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

/**
 * Shots kept on the phone until the server confirms them (D-005): a closed
 * tab, a reload or a dead battery loses nothing that was saved here.
 */
export class IndexedDbShotStore implements ShotStore {
  protected db?: Promise<IDBDatabase>;

  protected async store(mode: IDBTransactionMode) {
    this.db ??= open();
    return (await this.db).transaction(STORE, mode).objectStore(STORE);
  }

  async all(): Promise<PendingShot[]> {
    const shots = await request(
      (await this.store("readonly")).getAll() as IDBRequest<PendingShot[]>,
    );
    return shots.sort((a, b) => a.shotNumber - b.shotNumber);
  }

  async put(shot: PendingShot): Promise<void> {
    await request((await this.store("readwrite")).put(shot));
  }

  async delete(clientId: string): Promise<void> {
    await request((await this.store("readwrite")).delete(clientId));
  }
}

/** For tests, and for browsers without IndexedDB (some private modes). */
export class MemoryShotStore implements ShotStore {
  protected readonly shots = new Map<string, PendingShot>();

  async all(): Promise<PendingShot[]> {
    return [...this.shots.values()].sort((a, b) => a.shotNumber - b.shotNumber);
  }

  async put(shot: PendingShot): Promise<void> {
    this.shots.set(shot.clientId, shot);
  }

  async delete(clientId: string): Promise<void> {
    this.shots.delete(clientId);
  }
}

/**
 * IndexedDB when the browser allows it, else memory: a phone in a private
 * mode still shoots, it just keeps nothing across a closed tab.
 */
export const openShotStore = async (): Promise<ShotStore> => {
  try {
    const store = new IndexedDbShotStore();
    await store.all();
    return store;
  } catch {
    return new MemoryShotStore();
  }
};
