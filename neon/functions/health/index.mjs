export default {
  async fetch(request) {
    const secret = process.env.SOKO_FUNCTION_SECRET || "";
    const auth = request.headers.get("authorization") || "";
    if (!secret || auth !== "Bearer " + secret) {
      return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
    if (request.method !== "GET") {
      return Response.json({ ok: false, error: "Method not allowed" }, { status: 405 });
    }
    const databaseConfigured = Boolean(process.env.DATABASE_URL);
    return Response.json({
      ok: databaseConfigured,
      service: "soko-neon-function",
      runtime: "nodejs24",
      databaseConfigured,
      checkedAt: new Date().toISOString(),
    }, { status: databaseConfigured ? 200 : 503 });
  },
};
