const express = require("express")
const router = express.Router()
const {authenticateAdmin} = require('../../middilewares/auth')
const OrderController = require('../../controllers/users/orderController')

router.use("/orders", authenticateAdmin)

router.get('/orders/report', OrderController.report)
router.get('/orders',OrderController.getOrdersAdmin)
router.patch("/orders/:id/cod-collection", OrderController.confirmCodCollection);
router.patch("/orders/:id/status",OrderController.updateOrderStatus);



module.exports = router