import { Router } from "express";
import { runCronController } from "../controllers/internal.controller.js";

const router = Router();

// Tugas terjadwal untuk mode serverless
router.get("/cron", runCronController);

export default router;
