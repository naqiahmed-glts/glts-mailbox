import { defineConfig } from "drizzle-kit";
import { getDatabaseConfig } from "./lib/db/config";

const { url, authToken } = getDatabaseConfig();

export default defineConfig({
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dialect: "turso",
  dbCredentials: { url, authToken },
});
