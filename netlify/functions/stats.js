const ROOMS = {
  "entrance-men": "חדר שירותים גברים – קומת כניסה",
  "entrance-women": "חדר שירותים נשים – קומת כניסה",
  "entrance-accessible": "חדר שירותים נגיש – קומת כניסה",
  "minus1-men": "חדר שירותים גברים – קומה מינוס 1",
  "minus1-women": "חדר שירותים נשים – קומה מינוס 1",
  "minus1-accessible": "חדר שירותים נגיש – קומה מינוס 1",
};
export default async (req, context) => { const event={};
  try {
    const { getStore, connectLambda } = await import("@netlify/blobs");
    if (connectLambda) connectLambda(event);
    const store = getStore({ name: "reports", consistency: "strong" });
    const { blobs } = await store.list({ prefix: "events/" });
    const rooms = {};
    for (const [id, name] of Object.entries(ROOMS)) rooms[id] = { name, total: 0, ratings: {}, issues: {} };
    for (const b of blobs) {
      const e = await store.get(b.key, { type: "json" });
      if (!e || !rooms[e.room]) continue;
      const r = rooms[e.room]; r.total++;
      if (e.rating) r.ratings[e.rating] = (r.ratings[e.rating] || 0) + 1;
      for (const i of e.issues || []) r.issues[i] = (r.issues[i] || 0) + 1;
    }
    return new Response(JSON.stringify({ rooms, updated: new Date().toISOString() }), { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("Stats read failed", err);
    return new Response(JSON.stringify({ ok: false, error: String(err && err.message || err) }), { status: 500, headers: { "Content-Type": "application/json; charset=utf-8" } });
  }
};
