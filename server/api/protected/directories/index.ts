import { createFactory } from "hono/factory";
import { type DirectoryServicePort, provideDirectoryService } from "./context";
import { directoryRoutes } from "./routes";

const factory = createFactory();

/** フォルダとフォルダ共有の入口。Service が無ければ 404 で塞ぐ（fail closed）。 */
export function createDirectoryRoutes(service?: DirectoryServicePort) {
  return factory
    .createApp()
    .use("/directories", provideDirectoryService(service))
    .use("/directories/*", provideDirectoryService(service))
    .route("/", directoryRoutes);
}

export type { DirectoriesEnv, DirectoryServicePort } from "./context";
