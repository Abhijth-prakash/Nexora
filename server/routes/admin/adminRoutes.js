const express = require('express')
const router = express.Router()
const AdminController = require('../../controllers/Admin/adminController')


const { rateLimiters } = require("../../middilewares/rateLimiter");

router.post('/login', rateLimiters.adminLogin, AdminController.Login)
router.get('/logout',AdminController.Logout)
router.post('/forgetpass', rateLimiters.adminForgotPassword, AdminController.Forgetpassword)
router.post('/resetpass', rateLimiters.adminResetPassword, AdminController.Resetpassword)


module.exports = router