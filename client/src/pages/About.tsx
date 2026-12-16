import { ArrowRight, BadgeCheck, Headset, PackageCheck, ShieldCheck, SlidersHorizontal, Sparkles } from "lucide-react"
import { Link } from "react-router-dom"

const benefits = [
  { icon: ShieldCheck, title: "Secure shopping", description: "Shop with secure checkout and keep your account details in one place." },
  { icon: BadgeCheck, title: "Quality products", description: "Explore products for everyday needs and compare the details before choosing." },
  { icon: PackageCheck, title: "Convenient order management", description: "Review your orders, follow their progress, and manage returns from your account." },
  { icon: Sparkles, title: "Nexus AI", description: "Get shopping assistance when you want help exploring the catalog." },
  { icon: SlidersHorizontal, title: "A personal shopping experience", description: "Browse at your own pace and narrow your search to what matters to you." },
  { icon: Headset, title: "Customer support", description: "Reach our support team with questions about products, orders, or your account." },
]

export default function About() {
  return (
    <main className="bg-white text-neutral-900">
      <header className="border-b border-stone-200 bg-stone-100 px-6 py-20 text-center sm:py-28">
        <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">About Nexora</h1>
        <p className="mt-4 text-lg text-stone-600">Discover a smarter way to shop.</p>
      </header>
      <div className="mx-auto max-w-6xl space-y-16 px-6 py-14 sm:py-16">
        <div className="grid gap-8 md:grid-cols-2 md:gap-16">
          <section>
            <h2 className="text-2xl font-semibold tracking-tight">Who We Are</h2>
            <p className="mt-3 leading-relaxed text-stone-600">Nexora is an online shopping platform focused on convenience, quality products, and a smooth experience from browsing through delivery.</p>
          </section>
          <section>
            <h2 className="text-2xl font-semibold tracking-tight">Our Mission</h2>
            <p className="mt-3 leading-relaxed text-stone-600">We aim to make online shopping simple, accessible, and reliable, with tools that help you find products that suit your needs.</p>
          </section>
        </div>
        <section>
          <h2 className="text-2xl font-semibold tracking-tight">Why Choose Nexora</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {benefits.map(({ icon: Icon, title, description }) => (
              <article key={title} className="rounded-2xl border border-stone-200 p-6">
                <Icon aria-hidden="true" className="mb-4 size-6 text-[#c1583c]" />
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">{description}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="rounded-2xl bg-stone-100 p-7 sm:p-10">
          <h2 className="text-2xl font-semibold tracking-tight">Our Commitment</h2>
          <p className="mt-3 max-w-2xl leading-relaxed text-stone-600">We aim to earn your trust by respecting your privacy, making orders easy to manage, and helping when your shopping experience falls short.</p>
          <Link to="/products" className="mt-6 inline-flex items-center gap-2 rounded-full bg-neutral-900 px-6 py-3 text-sm font-semibold text-white hover:bg-neutral-700">
            Start Shopping <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </section>
      </div>
    </main>
  )
}
