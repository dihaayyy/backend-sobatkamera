import { redis, waitForRedisReady } from "../config/redis.js";
import { sendNotificationEmail } from "../config/mailer.js";
import { buildNotificationEmail } from "./notificationEmail.service.js";

const OUTBOX_KEY = "email:outbox";
const MAX_ATTEMPTS = 5;
const MISSING_TIMEOUT_MS = 10 * 60 * 1000;
const BATCH_SIZE = 50;

type OutboxEntry = { id: string; queuedAt: number; attempts: number };

export const queueNotificationEmail = async (notificationId: string) => {
  if (!redis) return;
  try {
    await waitForRedisReady();
    const entry: OutboxEntry = { id: notificationId, queuedAt: Date.now(), attempts: 0 };
    await redis.rpush(OUTBOX_KEY, JSON.stringify(entry));
  } catch (error) {
    console.error(`[email-outbox] failed to queue ${notificationId}:`, (error as Error).message);
  }
};

export const drainEmailOutbox = async () => {
  const result = { sent: 0, retried: 0, dropped: 0 };
  if (!redis) return result;
  await waitForRedisReady();

  const retry: OutboxEntry[] = [];
  for (let i = 0; i < BATCH_SIZE; i++) {
    const raw = await redis.lpop(OUTBOX_KEY);
    if (!raw) break;
    const entry = JSON.parse(raw) as OutboxEntry;

    try {
      const email = await buildNotificationEmail(entry.id);
      if (!email) {
        if (Date.now() - entry.queuedAt < MISSING_TIMEOUT_MS) retry.push(entry);
        else result.dropped++;
        continue;
      }
      await sendNotificationEmail(email.to, email.content);
      result.sent++;
    } catch (error) {
      if (entry.attempts + 1 < MAX_ATTEMPTS) {
        retry.push({ ...entry, attempts: entry.attempts + 1 });
      } else {
        result.dropped++;
        console.error(`[email-outbox] giving up on ${entry.id}:`, (error as Error).message);
      }
    }
  }

  if (retry.length > 0) {
    await redis.rpush(OUTBOX_KEY, ...retry.map((entry) => JSON.stringify(entry)));
    result.retried = retry.length;
  }
  return result;
};
