import { Router, type IRouter } from "express";
import healthRouter from "./health";
import guildRouter from "./guild";
import clanMembersRouter from "./clan-members";
import playerRouter from "./player";

const router: IRouter = Router();

router.use(healthRouter);
router.use(guildRouter);
router.use(clanMembersRouter);
router.use(playerRouter);

export default router;
