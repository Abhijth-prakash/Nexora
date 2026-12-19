const express = require('express')
const router = express.Router()
const { authenticateAdmin } = require("../../middilewares/auth")
const AdminController = require('../../controllers/Admin/adminController')


const { rateLimiters } = require("../../middilewares/rateLimiter");

router.post('/login', rateLimiters.adminLogin, AdminController.Login)
router.get('/session', authenticateAdmin, AdminController.Session)
router.get('/logout', authenticateAdmin, AdminController.Logout)
router.post('/forgetpass', rateLimiters.adminForgotPassword, AdminController.Forgetpassword)
router.post('/resetpass', rateLimiters.adminResetPassword, AdminController.Resetpassword)


module.exports = router