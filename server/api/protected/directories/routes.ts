import { createFactory } from "hono/factory";
import * as directories from "@/server/api/protected/directories/handlers/directories";
import * as directoryShares from "@/server/api/protected/directories/handlers/directory-shares";
import type { DirectoriesEnv } from "./context";

const factory = createFactory<DirectoriesEnv>();

export const directoryRoutes = factory
  .createApp()
  .get("/directories", ...directories.index)
  .post("/directories", ...directories.create)
  .patch("/directories/:id", ...directories.update)
  .delete("/directories/:id", ...directories.destroy)
  .get("/directories/:id/shares", ...directoryShares.index)
  .post("/directories/:id/shares", ...directoryShares.create)
  .patch("/directories/:id/shares/:shareId", ...directoryShares.update)
  .delete("/directories/:id/shares/:shareId", ...directoryShares.destroy);
