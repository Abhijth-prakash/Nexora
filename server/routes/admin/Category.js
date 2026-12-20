const express = require('express')
const router = express.Router()
const {authenticateAdmin} = require('../../middilewares/auth')
const CategoryController = require('../../controllers/Admin/CategoryController')
const catalogUpload = require('../../middilewares/catalogUpload')
const uploadImages = catalogUpload('image', 1)

router.use("/category", authenticateAdmin)


router.get('/category', CategoryController.getCategories);
router.get('/category/all', CategoryController.getallCategories);
router.get('/category/:id', CategoryController.getCategory);


router.post('/category', uploadImages, CategoryController.addCategory);
router.post('/category/:id/subcategories', CategoryController.addSubcategory);
router.patch("/category/:id/subcategories/:subId", CategoryController.updateSubcategory);
router.post('/category/hide/:id', CategoryController.Hidecategory);
router.post('/category/unhide/:id', CategoryController.unHidecategory);


router.patch('/category/:id', uploadImages, CategoryController.editCategory);


router.delete('/category/subCategory/:id/:subId', CategoryController.deleteSubcategory)
router.delete('/category/:id', CategoryController.deleteCategory);

module.exports = router