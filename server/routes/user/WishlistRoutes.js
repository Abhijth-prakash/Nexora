const router = require("express").Router();
const { authenticate } = require("../../middilewares/auth");
const WishlistController = require("../../controllers/users/wishlistController");

router.use(authenticate);
router.post("/", WishlistController.add);
router.get("/", WishlistController.list);
router.patch("/:itemId", WishlistController.remove);
router.get("/status/:productId", WishlistController.status);

module.exports = router;
