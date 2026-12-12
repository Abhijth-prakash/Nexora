const express = require("express");
const router = express.Router();
const BannerController = require("../../controllers/users/bannerController");

router.get("/banners", BannerController.getBanners);

module.exports = router;
