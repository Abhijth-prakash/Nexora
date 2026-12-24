import { Outlet, useLocation } from "react-router-dom";
import AnnouncementBar from "../AnnouncementBar";
import Navbar from "../Navbar";
import Footer from "../Footer";
import NexusAI from "../ai/NexusAI";

const excludedRoutes = [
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
      <header className="sticky top-0 z-40">
        <AnnouncementBar />
        <Navbar />
      </header>
      <Outlet />
      {!hideChatbot && <NexusAI />}
      <Footer />
    </>
  );
}

export default MainLayout;