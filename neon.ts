import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  // Neon Managed Better Auth is provisioned for the production branch.
  // SOKO's existing phone-or-email login and password hashes remain in the
  // application database until a deliberate user migration is planned.
  auth: true,
  aiGateway: true,
  buckets: {
    uploads: { access: "private" },
  },
  functions: {
    sokohealth: {
      name: "SOKO Backend Health",
      source: "neon/functions/health/index.mjs",
    },
  },
  preview: {
    realtime: {
      allowedOrigins: [
        "https://soko-tanzania.onrender.com",
        "http://localhost:3000",
      ],
    },
  },
});
