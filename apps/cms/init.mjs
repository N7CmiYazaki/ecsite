import { existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
if (!existsSync(".env") && !process.env.PAYLOAD_SECRET)
  writeFileSync(
    ".env",
    "PAYLOAD_SECRET=" + randomBytes(40).toString("hex") + "\n",
    { mode: 0o600 },
  );
