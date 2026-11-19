// Publish delivered Telegram cards to Redis `feed:out` for bbb-ws-gateway
// (the private WebSocket). Best-effort: never throws. FEED_OUT_CHANNEL=off disables.
import Redis from "ioredis";

let client: Redis | null = null;

function getClient(): Redis {
  if (!client) {
    client = new Redis(process.env.FEED_OUT_REDIS_URL || "redis://127.0.0.1:6379", {
      lazyConnect: false,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2000,
    });
    client.on("error", () => { /* logged on publish failure */ });
  }
  return client;
}

export function publishFeedOut(topic: string, chatId: string | number | undefined, text: string, data: unknown): void {
  const channel = (process.env.FEED_OUT_CHANNEL || "feed:out").trim();
  if (!topic || !text || channel.toLowerCase() === "off") return;
  try {
    const body = JSON.stringify({
      topic,
      ts: Date.now(),
      source: "polymarket",
      chat_id: Number(chatId) || 0,
      data: { event: "new", parse_mode: "MarkdownV2", ...(data as object) },
      text,
    });
    getClient().publish(channel, body).catch((err) => {
      console.error(`feed-out publish failed topic=${topic}: ${err?.message || err}`);
    });
  } catch (err: any) {
    console.error(`feed-out publish failed topic=${topic}: ${err?.message || err}`);
  }
}
