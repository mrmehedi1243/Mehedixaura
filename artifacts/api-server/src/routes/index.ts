import { Router, type IRouter } from "express";
import healthRouter from "./health";
import guildRouter from "./guild";

const router: IRouter = Router();

router.use(healthRouter);
router.use(guildRouter);

export default router;
