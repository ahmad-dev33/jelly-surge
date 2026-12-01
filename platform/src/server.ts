import { buildApp } from "./app.js";
import { config } from "./config.js";

const app = await buildApp();

const shutdown = async (signal: string): Promise<void> => {
  app.log.info({ signal }, "Shutting down");
  await app.close();
  process.exit(0);
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

try {
  await app.listen({ host: config.host, port: config.port });
  app.log.info(`Jelly Surge API ready on ${config.publicUrl}`);
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
