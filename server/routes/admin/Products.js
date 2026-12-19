const expres = require('express')
const router = expres.Router()
const {authenticateAdmin} = require('../../middilewares/auth')
const ProductController = require('../../controllers/Admin/ProductController')
const catalogUpload = require('../../middilewares/catalogUpload')
const uploadImages = catalogUpload('images', 5)


router.use("/products", authenticateAdmin)

router.get('/products',ProductController.GetProducts)
router.get('/products/:id',ProductController.GetProductbyid)
router.post('/products', uploadImages, ProductController.addProduct)
router.patch('/products/visible', ProductController.visibleToggle);
router.delete('/products/:id', ProductController.DeleteProduct);
router.patch('/products/:id',uploadImages,ProductController.UpdateProduct);


router.post('/products/:id/variant',uploadImages,ProductController.addVariant)
router.delete('/products/:id/:variantId',ProductController.deleteVariant)

module.exports = router