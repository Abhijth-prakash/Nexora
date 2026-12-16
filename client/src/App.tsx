import About from "./pages/About"
import Contact from "./pages/Contact"
import { Route, Routes } from "react-router-dom"
import { ToastContainer } from "react-toastify"
import "react-toastify/dist/ReactToastify.css"

import Register from "./pages/Register"
import Home from "./pages/Home"
import OtpVerify from "./pages/OtpVerify"
import Login from "./pages/Login"
import Forgetpass from "./pages/Forgetpass"
import Resetpass from "./pages/Resetpass"
import Profile from "./pages/Profile"
import Address from "./pages/Address/Address"
import ChangePass from "./pages/Profile/ChangePass"
import EditProfile from "./pages/Profile/EditProfile"
import Product from "./pages/Products/Product"
import ProductList from "./pages/Products/ProductList"
import Cart from "./pages/cart/Cart"
import {ProtectedRoutes,PaymentRoutes} from "./components/ProtectedRoutes"
import NotFound from "./pages/NotFound"
import MainLayout from "./components/layouts/MainLayout"
import Checkout from "./pages/orders/Checkout"
import Payment from "./pages/orders/Payment"
import OrderSuccess from "./components/OrderSuccess"
import Orders from "./pages/orders/Orders"
import Order from "./pages/orders/Order"
import Wallet from "./pages/wallet/Wallet"
import Cancelled from "./pages/orders/Cancelled"
import Returns from "./pages/orders/Returns"
import ReturnDetails from "./pages/orders/ReturnDetails"
import Ai from "./pages/ai/ai"


function App() {
  return (
    <>
      <Routes>
        {/* auth */}
        <Route element={<ProtectedRoutes />}>
          <Route path="/auth/register" element={<Register />} />
          <Route path="/auth/login" element={<Login />} />
          <Route path="/auth/forgetpass" element={<Forgetpass />} />
          <Route path="/auth/resetpass" element={<Resetpass />} />
        </Route>

        <Route path="/auth/verify" element={<OtpVerify />} />

     
        <Route element={<MainLayout />}>
          {/* home */}
          <Route path="/" element={<Home />} />

          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />

          {/* profile */}
          <Route path="/myprofile" element={<Profile />} />
          <Route path="/profile/address" element={<Address />} />
          <Route path="/profile/changePassword" element={<ChangePass />} />
          <Route path="/profile/editProfile" element={<EditProfile />} />

          {/* products */}
          <Route path="/products" element={<ProductList />} />
          <Route path="/category/products/:slug" element={<ProductList />} />
          <Route path="/product/:id" element={<Product />} />

          {/* cart */}
          <Route path="/users/cart" element={<Cart />} />


          {/* order */}
          <Route path="/users/Checkout" element={<Checkout />} />
          <Route path="/users/orders" element={<Orders />} />
          <Route path="/users/orders/:orderId" element={<Order />} />
          <Route path="/users/orders/cancelled" element={<Cancelled />} />
          <Route path="/users/orders/returns" element={<Returns />} />
          <Route path="/users/orders/returns/:id" element={<ReturnDetails />} />


          {/* wallet */}
          <Route path="/users/Wallet" element={<Wallet />} />


           {/* payment */}
           <Route element={<PaymentRoutes />}>
          <Route path="/users/payment" element={<Payment />} />
          <Route path="/users/payment/sucess" element={<OrderSuccess />} />
          </Route>
      
      
          
          <Route path="/users/chatbot" element={<Ai />} />
          
          



          {/* 404 catch-all */}
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>

      <ToastContainer position="top-right" autoClose={3000} theme="light" />
    </>
  )
}

export default App