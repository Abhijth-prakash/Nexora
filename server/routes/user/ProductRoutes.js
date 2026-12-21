const express = require("express");
const router = express.Router();
const CatalogSearchController = require("../../controllers/users/catalogSearchController");
const {authenticate} = require('../../middilewares/auth');
const ProductsController = require("../../controllers/users/productsController");



router.get('/catalog/suggestions', CatalogSearchController.suggest);
router.get('/catalog/facets', ProductsController.getCatalogFacets)
router.get('/products',ProductsController.getProducts)
router.get('/product',ProductsController.GetProductbyid)
router.get('/category',ProductsController.getCategories)
router.get('/category-tree', ProductsController.getCategoryTree)


router.get('/products/review', ProductsController.getReviews)
router.use("/products", authenticate)
router.post('/products/review',ProductsController.createReview)
router.patch('/products/review/:reviewId', ProductsController.updateReview)
router.get('/products/reviews/eligibility/:productId',ProductsController.checkEligible)

module.exports = router