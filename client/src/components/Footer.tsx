import { Wallet } from "lucide-react"
import { useEffect } from "react"
import { Link } from "react-router-dom"
import { useAppDispatch, useAppSelector } from "../redux/hooks"
import { getCategoryTree } from "../redux/features/productSlice"

interface FooterLink {
  label: string
  to?: string
}

const careLinks: FooterLink[] = [
  { label: "Contact Us", to: "/contact" },
  { label: "Frequently Asked Questions" },
  { label: "Shipping & Delivery" },
  { label: "Returns & Refunds", to: "/users/orders/returns" },
  { label: "Track Order", to: "/users/orders" },
  { label: "My Account", to: "/myprofile" },
]

const aboutLinks: FooterLink[] = [
  { label: "Our Story", to: "/about" },
  { label: "Careers" },
  { label: "Blog" },
  { label: "Privacy Policy" },
  { label: "Terms & Conditions" },
]

const heading = "mb-3 text-sm font-semibold text-white"

const FooterColumn = ({ title, links }: { title: string; links: FooterLink[] }) => (
  <section className="sm:col-span-2 lg:col-span-1">
    <h3 className={heading}>{title}</h3>
    <ul className="space-y-2">
      {links.map(({ label, to }) => (
        <li key={label}>
          {to ? (
            <Link to={to} className="text-neutral-300 transition-colors hover:text-[#ff5a1f] focus-visible:text-[#ff5a1f]">
              {label}
            </Link>
          ) : label}
        </li>
      ))}
    </ul>
  </section>
)

const SocialIcons = () => (
  <div className="mt-4 flex gap-4 text-neutral-300">
    <svg role="img" aria-label="Instagram" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1.2" fill="currentColor" stroke="none" />
    </svg>
    <svg role="img" aria-label="Facebook" className="size-5" viewBox="0 0 24 24" fill="currentColor">
      <path d="M14 22v-9h3l.5-3.5H14V7c0-1 .4-1.6 1.8-1.6H18V2.2L15 2c-3 0-5 1.8-5 5v2.5H7V13h3v9z" />
    </svg>
    <svg role="img" aria-label="LinkedIn" className="size-5" viewBox="0 0 24 24" fill="currentColor">
      <circle cx="4.5" cy="4.5" r="2.2" />
      <path d="M2.5 8H6.5V22H2.5ZM9 8h4v2c1-1.6 2.4-2.3 4.2-2.3 3.6 0 4.8 2.4 4.8 6V22h-4v-7.4c0-2.2-.7-3.2-2.3-3.2S13 12.6 13 15v7H9Z" />
    </svg>
  </div>
)

const SecurePayments = () => (
  <section className="col-start-2 row-start-3 sm:mt-5">
    <h3 className={heading}>Secure Payments</h3>
    <div className="flex flex-wrap gap-2 text-xs font-bold text-slate-900">
      <span className="inline-flex h-7 items-center rounded bg-white px-2 italic">
        <svg aria-hidden="true" width="13" height="16" viewBox="0 0 13 16">
          <path fill="#3395ff" d="M3 5 13 0 8 16H4l3-10-5 3Z" />
          <path fill="#072654" d="m2 10 5-3-3 9H0Z" />
        </svg>
        Razorpay
      </span>
      <span className="inline-flex h-7 items-center rounded bg-white px-2 text-sm italic tracking-wide text-neutral-600">
        UPI
        <svg aria-hidden="true" width="13" height="16" viewBox="0 0 13 16">
          <path fill="#16864b" d="M8 0l5 8-10 8Z" />
          <path fill="#ed811d" d="M5 0l5 8-10 8Z" />
        </svg>
      </span>
      <span className="inline-flex h-7 items-center gap-1 rounded bg-white px-2">
        <Wallet size={14} aria-hidden="true" /> Wallet
      </span>
    </div>
  </section>
)

const Footer = () => {
  const dispatch = useAppDispatch()
  const { categoryTree, categoryTreeStatus } = useAppSelector(state => state.productData)
  useEffect(() => {
    if (categoryTreeStatus === "idle") void dispatch(getCategoryTree())
  }, [dispatch, categoryTreeStatus])

  function categoryLink(label: string): FooterLink {
    const matches = (item: { name: string }) => item.name.trim().toLowerCase() === label.toLowerCase()
    const category = categoryTree.find(matches)
    if (category) return { label, to: `/category/products/${category._id}` }
    for (const parent of categoryTree) {
      const child = parent.subCategories.find(matches)
      if (child) return { label, to: `/category/products/${parent._id}?subCategory=${child._id}` }
    }
    return { label }
  }

  const shopLinks = [
    { label: "New Arrivals", to: "/products?sort=new" },
    { label: "Best Sellers" },
    ...["Fashion", "Electronics", "Accessories"].map(categoryLink),
    { label: "All Products", to: "/products" },
  ]

  return (
    <footer className="bg-[#111111] text-[13px] leading-5 text-neutral-400">
      {/* Keep the right edge clear of the fixed Nexus AI launcher. */}
      <div className="mx-auto max-w-7xl pl-5 pr-[4.5rem] sm:pl-8 sm:pr-24 min-[1440px]:pr-8">
        <div className="grid grid-cols-[.85fr_1.15fr] gap-x-4 gap-y-7 py-9 sm:grid-cols-6 sm:gap-x-6 lg:grid-cols-[1.25fr_.8fr_1.1fr_.95fr_1.65fr] lg:py-12">
          <div className="col-span-2 sm:col-span-3 lg:col-span-1">
            <span className="text-xl font-extrabold tracking-tight text-white">NEXORA</span>
            <p className="mt-3 max-w-64">Modern products for modern lifestyles. Quality, style, and convenience in one place.</p>
            <SocialIcons />
          </div>
          <FooterColumn title="Shop" links={shopLinks} />
          <FooterColumn title="Help & Support" links={careLinks} />
          <FooterColumn title="About" links={aboutLinks} />
          <div className="contents min-w-0 sm:block sm:col-span-3 sm:col-start-4 sm:row-start-1 lg:col-span-1 lg:col-start-auto lg:row-start-auto">
            <section className="col-span-2 min-w-0">
              <h3 className={heading}>Stay Updated</h3>
              <p>Get the latest products, exclusive offers, and exciting updates.</p>
              <fieldset disabled className="mt-3 flex min-w-0">
                <input type="email" aria-label="Email address" placeholder="Your email" className="h-10 min-w-0 flex-1 rounded-l-md border border-r-0 border-neutral-700 bg-neutral-900 px-3 placeholder:text-neutral-400" />
                <button type="button" className="rounded-r-md bg-[#ff5a1f] px-3 font-semibold text-black disabled:cursor-not-allowed">Subscribe</button>
              </fieldset>
              <p className="mt-1 text-xs">Subscriptions are currently unavailable.</p>
            </section>
            <SecurePayments />
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t border-neutral-800 py-5 text-xs md:flex-row md:justify-between">
          <p>© {new Date().getFullYear()} Nexora. All rights reserved.</p>
          <p>Secure Checkout | Easy Returns | Customer Support</p>
        </div>
      </div>
    </footer>
  )
}

export default Footer
