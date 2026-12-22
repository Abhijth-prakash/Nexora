const health = require("../controllers/health");


//user Routes
const contactRoutes = require('./user/ContactRoutes')
const concernRoutes = require('./admin/Concerns')
const authRoutes = require('./user/authRoutes')
const addressRoutes = require('./user/addressRoutes')
const productRoutes = require('./user/ProductRoutes')
const bannerRoutes = require('./user/BannerRoutes')
const couponRoutes = require('./user/CouponRoutes')
const wishlistRoutes = require("./user/WishlistRoutes")
const cartRoutes = require('./user/CartRoutes')
const orderRoutes = require('./user/orderRoutes')
const walletRoutes = require('./user/walletRoutes')
const conversationRoutes = require('./user/conversationRoutes')


//admin Routes
const adminRoutes = require('./admin/adminRoutes')
const adminUserRoutes = require('./admin/adminUser')
const category = require('./admin/Category')
const products = require('./admin/Products')
const banners = require('./admin/Banners')
const coupons = require('./admin/Coupons')
const orders = require('./admin/Orders')
const returns = require('./admin/Return')


const setupRoutes = (app) => {
  app.get("/api/health", health);
  
  //user
  app.use("/api", contactRoutes);
  app.use("/api/auth", authRoutes);
  app.use('/api/profile',addressRoutes)
  app.use('/api/users',bannerRoutes)
  app.use('/api/users',productRoutes)
  app.use('/api/users',couponRoutes)
  app.use("/api/users/wishlist", wishlistRoutes)
  app.use('/api/users',cartRoutes)
  app.use('/api/users',orderRoutes)
  app.use('/api/users',walletRoutes)
  app.use('/api/users', conversationRoutes)


  //admin 
  app.use("/api/admin", concernRoutes);
  app.use("/api/admin",adminRoutes)
  app.use("/api/admin",adminUserRoutes)
  app.use("/api/admin",banners)
  app.use("/api/admin",category)
  app.use("/api/admin",products)
  app.use("/api/admin",coupons)
  app.use("/api/admin",orders)
  app.use("/api/admin",returns)
  
 
};



module.exports = setupRoutes