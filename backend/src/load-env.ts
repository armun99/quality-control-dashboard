import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

dotenv.config({ path: path.join(backendRoot, ".env") });
if (process.env.QC_SKIP_ENV_LOCAL !== "1") {
  dotenv.config({ path: path.join(backendRoot, ".env.local"), override: true });
}
