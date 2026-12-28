
// Netlify Function: forwards a restroom report to a Telegram bot.
// The bot token stays server-side in Netlify environment variables:
//   TELEGRAM_BOT_TOKEN  - token from @BotFather
//   TELEGRAM_CHAT_ID    - chat/group id that receives reports
//                         (several ids can be separated by commas)

const ROOMS = {
  "entrance-men": "חדר שירותים גברים – קומת כניסה",
  "entrance-women": "חדר שירותים נשים – קומת כניסה",
  "entrance-accessible": "חדר שירותים נגיש – קומת כניסה",
  "minus1-men": "חדר שירותים גברים – קומה מינוס 1",
  "minus1-women": "חדר שירותים נשים – קומה מינוס 1",
  "minus1-accessible": "חדר שירותים נגיש – קומה מינוס 1",
};

const ISSUES = [
  "חוסר סבון ידיים",
  "חוסר נייר טואלט",
  "חוסר מגבות נייר",
  "פח אשפה מלא",
  "ניקיון מראות / כיורים",
  "ניקיון אסלות",
  "תקלה טכנית",
  "ניקיון רצפות",
];

function reply(statusCode, obj) { return new Response(JSON.stringify(obj), { status: statusCode, headers: { "Content-Type": "application/json; charset=utf-8" } }); }

export default async (req, context) => { const event = {};
  if (req.method !== "POST") return reply(405, { ok: false, error: "method not allowed" });
  let data;
  try { data = await req.json(); }
  catch { return reply(400, { ok: false, error: "bad json" }); }

  if (data.website) return reply(200, { ok: true }); // honeypot: silently drop bots

  const roomName = ROOMS[data.room];
  if (!roomName) return reply(400, { ok: false, error: "unknown room" });

  const issues = Array.isArray(data.issues) ? data.issues.filter((i) => ISSUES.includes(i)) : [];
  const RATINGS=["גרוע מאוד 😡","לא טוב 🙁","בסדר 😐","טוב 🙂","מצוין 😍"];
  const rating = RATINGS.includes(data.rating) ? data.rating : "";
  const note = typeof data.note === "string" ? data.note.trim().slice(0, 1000) : "";
  if (!issues.length && !note && !rating) return reply(400, { ok: false, error: "empty report" });

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatIds = (process.env.TELEGRAM_CHAT_ID || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!token || !chatIds.length) {
    console.error("Missing TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID environment variables");
    return reply(500, { ok: false, error: "not configured" });
  }

  const time = new Intl.DateTimeFormat("he-IL", {
    timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short",
  }).format(new Date());

  const lines = ["🚻 דיווח חדש מחדר שירותים", "📍 " + roomName, "🕐 " + time, ""];
  if (issues.length) lines.push("דורש טיפול מידי:", ...issues.map((i) => "• " + i), "");
  if (rating) lines.push("שביעות רצון: " + rating, "");
  if (note) lines.push("הערות נוספות:", note);
  const text = lines.join("\n");

  try {
    for (const chatId of chatIds) {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) {
        console.error("Telegram error", res.status, body.description || "");
        return reply(502, { ok: false, error: "telegram failed" });
      }
    }
  } catch (err) {
    console.error("Telegram request failed", err);
    return reply(502, { ok: false, error: "telegram failed" });
  }

  // Save an anonymous event for the statistics page (never blocks the report).
  try {
    const { getStore, connectLambda } = await import("@netlify/blobs");
    if (connectLambda) connectLambda(event);
    const store = getStore({ name: "reports", consistency: "strong" });
    const key = "events/" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
    await store.setJSON(key, { room: data.room, roomName, issues, rating, at: new Date().toISOString() });
  } catch (err) { console.error("Stats save failed", err); }

  return reply(200, { ok: true });
};
