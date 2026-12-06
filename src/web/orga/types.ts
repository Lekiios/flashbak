import type { AdminController } from "../../api/controllers/AdminController.ts";

type Data<A> = A extends { run: (...args: never[]) => Promise<infer R> }
  ? R
  : never;

export type EventView = Data<AdminController["getEvent"]>;
export type GuestView = Data<AdminController["listGuests"]>["guests"][number];
export type PhotoView = Data<AdminController["listPhotos"]>["photos"][number];
