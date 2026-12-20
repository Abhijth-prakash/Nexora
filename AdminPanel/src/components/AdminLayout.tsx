import { Outlet } from "react-router-dom"
import AdminSidebar from "./Adminsidebar"

const AdminLayout = () => (
  <div className="flex min-h-screen">
    <AdminSidebar />
    <div className="min-w-0 flex-1 max-lg:[&>div>main]:pt-16">
      <Outlet />
    </div>
  </div>
)

export default AdminLayout
