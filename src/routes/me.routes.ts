import { Router } from "express";
import { getMySummaryController } from "../controllers/me.controller.js";
import { authenticateToken } from "../middlewares/jwtAuth.js";

const router = Router();

router.use(authenticateToken);

router.get("/summary", getMySummaryController);

export default router;
