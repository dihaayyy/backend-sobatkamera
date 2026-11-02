import { Router } from "express";
import { getPublicStoreController } from "../controllers/store.controller.js";

const router = Router();

router.get("/:slug", getPublicStoreController);

export default router;
