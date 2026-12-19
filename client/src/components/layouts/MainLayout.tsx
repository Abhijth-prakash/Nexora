import { Outlet, useLocation } from "react-router-dom";
import Navbar from "../Navbar";
import Footer from "../Footer";
import NexusAI from "../ai/NexusAI";

const excludedRoutes = [
  "/users/cart",
  "/users/checkout",
  "/users/payment",
  "/users/chatbot",
  "/profile/changepassword",
];

function MainLayout() {
  const { pathname } = useLocation();

  const currentPath = pathname.toLowerCase();

  const hideChatbot = excludedRoutes.some(
    (route) =>
      currentPath === route ||
      currentPath.startsWith(`${route}/`)
  );

  return (
    <>
      <Navbar />
      {!hideChatbot && <NexusAI />}
      <Outlet />
      <Footer />
    </>
  );
}

export default MainLayout;