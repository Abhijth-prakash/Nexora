const express = require("express");
const router = express.Router();
const { authenticateAdmin } = require("../../middilewares/auth");
const BannerController = require("../../controllers/Admin/BannerController");
const catalogUpload = require("../../middilewares/catalogUpload");
const uploadImage = catalogUpload("image", 1);

router.get("/banners", authenticateAdmin, BannerController.listBanners);
router.post("/banners", authenticateAdmin, uploadImage, BannerController.addBanner);
router.delete("/banners/:id", authenticateAdmin, BannerController.deleteBanner);
router.patch("/banners/:id", authenticateAdmin, uploadImage, BannerController.updateBanner);
router.patch("/banners/:id/visible", authenticateAdmin, BannerController.visibleToggle);

module.exports = router;
