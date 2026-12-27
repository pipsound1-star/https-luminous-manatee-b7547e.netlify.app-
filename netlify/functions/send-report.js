
// Netlify Function: forwards a restroom report to a Telegram bot.
// The bot token stays server-side in Netlify environment variables:
//   TELEGRAM_BOT_TOKEN  - token from @BotFather
//   TELEGRAM_CHAT_ID    - chat/group id that receives reports
//                         (several ids can be separated by commas)

const ROOMS = {
  "entrance-men": "חדר שירותים קומת כניסה – גברים",
  "entrance-women": "חדר שירותים קומת כניסה – נשים",
  "entrance-accessible": "חדר שירותים קומת כניסה – נגישות",
  "minus1-men": "חדר שירותים קומה מינוס 1 – גברים",
  "minus1-women": "חדר שירותים קומה מינוס 1 – נשים",
  "minus1-accessible": "חדר שירותים קומה מינוס 1 – נגישות",
};

const ISSUES = [
  "חסר סבון ידיים",
  "חסר נייר טואלט",
  "חסר נייר ידיים",
  "פח מלא",
  "כיור סתום",
  "שירותים מלוכלכים",
];

function reply(statusCode, obj) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(obj),
  };
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return reply(405, { ok: false, error: "method not allowed" });

  let data;
  try { data = JSON.parse(event.body || "{}"); }
  catch { return reply(400, { ok: false, error: "bad json" }); }

  if (data.website) return reply(200, { ok: true }); // honeypot: silently drop bots

  const roomName = ROOMS[data.room];
  if (!roomName) return reply(400, { ok: false, error: "unknown room" });

  const issues = Array.isArray(data.issues) ? data.issues.filter((i) => ISSUES.includes(i)) : [];
  const note = typeof data.note === "string" ? data.note.trim().slice(0, 1000) : "";
  if (!issues.length && !note) return reply(400, { ok: false, error: "empty report" });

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
  if (issues.length) lines.push("בעיות שסומנו:", ...issues.map((i) => "• " + i), "");
  if (note) lines.push("הערה / תגובה / תלונה:", note);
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

  return reply(200, { ok: true });
};
