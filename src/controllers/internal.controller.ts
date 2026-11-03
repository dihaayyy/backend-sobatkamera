import { timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { runScheduledTasks } from "../services/scheduledTasks.service.js";
import { response } from "../utils/response.js";

const isAuthorizedCron = (header: string | undefined) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const received = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return received.length === expected.length && timingSafeEqual(received, expected);
};

// GET /internal/cron
export const runCronController = async (req: Request, res: Response) => {
  if (!isAuthorizedCron(req.header("authorization"))) {
    return response.error(res, "Unauthorized", 401);
  }

  const result = await runScheduledTasks();
  return response.success(res, result, "Scheduled tasks completed");
};
