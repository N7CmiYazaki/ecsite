import { buildConfig, getPayload } from "payload";
import { sqliteD1Adapter } from "@payloadcms/db-d1-sqlite";
export async function initCMS(env) {
  return getPayload({
    config: buildConfig({
      telemetry: false,
      logger: console,
      secret: env.PAYLOAD_SECRET,
      db: sqliteD1Adapter({ binding: env.DB, push: false }),
      collections: [
        {
          slug: "products",
          dbName: "ecsite_products",
          timestamps: false,
          lockDocuments: false,
          fields: [
            { name: "name", type: "text", required: true },
            { name: "category", type: "text", required: true },
            {
              name: "price",
              type: "number",
              required: true,
              min: 1,
              max: 10000000,
            },
            { name: "description", type: "textarea", required: true },
            { name: "gallery", type: "textarea", defaultValue: "[]" },
            { name: "imageWebp", type: "textarea", required: true },
            {
              name: "approval",
              type: "select",
              options: ["pending", "approved", "rejected"],
              defaultValue: "pending",
            },
            { name: "active", type: "checkbox", defaultValue: false },
            { name: "reviewedBy", type: "text" },
            { name: "updatedAt", dbName: "updated_at", type: "text" },
          ],
        },
      ],
    }),
  });
}
