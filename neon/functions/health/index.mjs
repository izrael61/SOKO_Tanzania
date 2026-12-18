export default {
  async fetch(request) {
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
