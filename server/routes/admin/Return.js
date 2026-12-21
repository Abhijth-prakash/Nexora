const express = require('express')
const router = express.Router()
const {authenticateAdmin} = require('../../middilewares/auth')
const ReturnController = require('../../controllers/Admin/ReturnController')

//admin
router.post("/return/:returnId/status",authenticateAdmin,ReturnController.updateReturnStatus);
router.get("/returns",authenticateAdmin,ReturnController.getAllReturns);

module.exports = router