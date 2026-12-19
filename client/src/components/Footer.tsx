import { useEffect } from "react"
import { useAppDispatch, useAppSelector } from "../redux/hooks"
import { getCategoryTree } from "../redux/features/productSlice"
import { Link } from "react-router-dom"

/* ------------------------------------------------------------------ */
/*  Static link data                                                    */
/* ------------------------------------------------------------------ */

const careLinks = [
  { label: "Contact Us", to: "/contact" },
  { label: "Track Order", to: "/users/orders" },
]

const aboutLinks = [{ label: "About Us", to: "/about" }]

interface FooterColumnProps {
  heading: string
  links: { label: string; to: string }[]
}

const FooterColumn = ({ heading, links }: FooterColumnProps) => (
  <div className="flex flex-col gap-2">
    <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-white">
      {heading}
    </h3>
    <ul className="flex flex-col gap-[9px]">
      {links.map((link) => (
        <li key={link.label}>
          <Link
            to={link.to}
            className="text-[13px] text-[#9a9a9a] transition-colors duration-150 hover:text-white"
          >
            {link.label}
          </Link>
        </li>
      ))}
    </ul>
  </div>
)

/* ------------------------------------------------------------------ */
/*  Payment badge                                                       */
/* ------------------------------------------------------------------ */

const PaymentBadge = ({ label }: { label: string }) => (
  <span className="inline-flex h-7 min-w-[44px] items-center justify-center rounded border border-[#3a3a3a] bg-[#1a1a1a] px-2 text-[11px] font-bold tracking-wide text-white">
    {label}
  </span>
)

/* ------------------------------------------------------------------ */
/*  Footer                                                              */
/* ------------------------------------------------------------------ */

const Footer = () => {
  const dispatch = useAppDispatch()
  const { categoryTree, categoryTreeStatus } = useAppSelector(state => state.productData)
  useEffect(() => {
    if (categoryTreeStatus === "idle") void dispatch(getCategoryTree())
  }, [dispatch, categoryTreeStatus])

  const shopLinks = [
    { label: "All Products", to: "/products" },
    ...categoryTree.map(category => ({ label: category.name, to: `/category/products/${category._id}` })),
  ]

  return (
    <footer className="w-full bg-[#111111]">
      {/* Main grid */}
      <div className="mx-auto max-w-7xl px-6 py-10 lg:px-16">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4">

          {/* Brand column */}
          <div className="col-span-2 flex flex-col gap-3 md:col-span-1">
            <span className="text-xl font-extrabold tracking-tight text-white">
              NEXORA
            </span>
            <p className="text-[13px] leading-relaxed text-[#9a9a9a]">
              Elevate your style with Nexora.
              <br />
              Premium quality. Timeless fashion.
            </p>
          </div>

          {/* Shop */}
          <FooterColumn heading="Shop" links={shopLinks} />

          {/* Customer Care */}
          <FooterColumn heading="Customer Care" links={careLinks} />

          {/* About */}
          <FooterColumn heading="About" links={aboutLinks} />


        </div>
      </div>

      {/* Divider */}
      <div className="border-t border-[#2a2a2a]" />

      {/* Bottom bar */}
      <div className="mx-auto max-w-7xl px-6 py-4 lg:px-16">
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[12px] text-[#6a6a6a]">
            © {new Date().getFullYear()} Nexora. All rights reserved.
          </p>
          <div className="flex items-center gap-2">
            <span className="mr-1 text-[11px] text-[#6a6a6a]">We Accept</span>
            <PaymentBadge label="VISA" />
            <PaymentBadge label="UPI" />
            <PaymentBadge label="R" />
          </div>
        </div>
      </div>
    </footer>
  )
}

export default Footer
