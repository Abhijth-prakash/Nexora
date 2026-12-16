const router = require("express").Router();
const { authenticateAdmin } = require("../../middilewares/auth");
const { rateLimiters } = require("../../middilewares/rateLimiter");
const controller = require("../../controllers/Admin/CustomerConcernController");

router.use("/concerns", authenticateAdmin);
router.get("/concerns", controller.list);
router.get("/concerns/:id", controller.details);
router.patch("/concerns/:id/read", controller.markRead);
router.patch("/concerns/:id/status", controller.updateStatus);

router.post("/concerns/:id/reply", rateLimiters.concernReply, controller.reply);

module.exports = router;
