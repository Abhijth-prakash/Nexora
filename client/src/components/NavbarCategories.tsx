import { ChevronDown, ChevronRight } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { Link, useLocation, useMatch } from "react-router-dom"
import { Skeleton } from "../loading/skeleton"
import { getCategoryTree } from "../redux/features/productSlice"
import { useAppDispatch, useAppSelector } from "../redux/hooks"
import { catalogId } from "../utils/catalogFilters"

export default function NavbarCategories({ mobile = false, onSelect }: {
  mobile?: boolean
  onSelect?: () => void
}) {
  const dispatch = useAppDispatch()
  const { categoryTree, categoryTreeStatus } = useAppSelector(state => state.productData)
  const location = useLocation()
  const categoryRoute = useMatch("/category/products/:slug")
  const listing = useMatch("/products")
  const [expanded, setExpanded] = useState(false)
  const [pinned, setPinned] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()

  const params = new URLSearchParams(categoryRoute || listing ? location.search : "")
  const activeCategory = catalogId(categoryRoute?.params.slug) || catalogId(params.get("category"))
  const activeSubcategory = catalogId(params.get("subCategory"))
  params.delete("category")
  params.delete("subCategory")
  params.delete("page")
  const search = params.toString()

  function open() {
    setExpanded(true)
    if (categoryTreeStatus === "idle") void dispatch(getCategoryTree())
  }

  function close() {
    setPinned(false)
    setExpanded(false)
  }

  useEffect(() => { close() }, [location.key])

  useEffect(() => {
    if (!expanded || mobile) return
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close()
    }
    document.addEventListener("pointerdown", outside)
    return () => document.removeEventListener("pointerdown", outside)
  }, [expanded, mobile])

  return (
    <div ref={root} className="relative"
      onPointerEnter={mobile ? undefined : event => {
        if (event.pointerType !== "touch") open()
      }}
      onPointerLeave={mobile ? undefined : event => {
        if (event.pointerType !== "touch" && !pinned && !event.currentTarget.querySelector(":focus-visible")) {
          setExpanded(false)
        }
      }}
      onBlur={mobile ? undefined : event => {
        if (!event.currentTarget.contains(event.relatedTarget)) close()
      }}
      onKeyDown={event => {
        if (event.key !== "Escape" || !expanded) return
        event.preventDefault()
        event.stopPropagation()
        close()
        trigger.current?.focus()
      }}
    >
      <button ref={trigger} type="button" aria-controls={id} aria-expanded={expanded} data-active={Boolean(activeCategory)}
        onClick={() => {
          if (expanded && (mobile || pinned)) close()
          else { setPinned(true); open() }
        }}
        className={`flex cursor-pointer items-center gap-1.5 rounded-sm text-left text-[#4a4a4a] data-[active=true]:font-semibold data-[active=true]:text-[#0a0a0a] transition-colors hover:text-[#b84a24] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff5a1f] ${mobile ? "w-full min-h-11 justify-between px-3 py-2.5" : "border-b-2 border-transparent pb-1"}`}
      >
        Categories
        <ChevronDown aria-hidden="true" size={14} className={`motion-safe:transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>
      <div id={id} inert={!expanded} aria-hidden={!expanded}
        className={mobile
          ? (expanded ? "ml-3 border-l border-slate-200 pl-2" : "hidden")
          : `absolute right-0 top-full z-50 w-60 pt-2 motion-safe:transition-[opacity,translate,visibility] motion-safe:duration-150 ${expanded ? "visible translate-y-0 opacity-100" : "invisible pointer-events-none -translate-y-1 opacity-0"}`}
      >
        <div className={mobile ? "" : "max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"}>
          {expanded && (categoryTreeStatus === "idle" || categoryTreeStatus === "loading") && (
            <div role="status" aria-label="Loading categories" className="space-y-2 p-3">
              <Skeleton variant="text" className="w-28" />
              <Skeleton variant="text" className="w-20" />
            </div>
          )}
          {categoryTreeStatus === "error" && (
            <div role="status" className="px-3 py-2 text-sm text-slate-600">
              <p>Couldn’t load categories.</p>
              <button type="button" className="mt-1 underline" onClick={() => void dispatch(getCategoryTree())}>Try again</button>
            </div>
          )}
          {categoryTreeStatus === "ready" && !categoryTree.length && (
            <p role="status" className="px-3 py-2 text-sm text-slate-600">No categories available.</p>
          )}
          <ul>
            {categoryTree.map(category => (
              <li key={category._id}>
                <Link
                  to={{ pathname: `/category/products/${category._id}`, search }}
                  aria-current={category._id === activeCategory && !activeSubcategory ? "page" : undefined}
                  onClick={() => {
                    close()
                    if (!mobile) trigger.current?.focus()
                    onSelect?.()
                  }}
                  className="flex max-md:min-h-11 items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-700 hover:bg-orange-50 hover:text-[#a94420] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#ff5a1f] aria-[current=page]:bg-orange-50 aria-[current=page]:font-semibold aria-[current=page]:text-[#a94420]"
                >
                  <span className="min-w-0 whitespace-normal break-words">{category.name}</span>
                  <ChevronRight aria-hidden="true" size={14} className="shrink-0" />
                </Link>
                {category.subCategories.length > 0 && <ul className="ml-3 border-l border-slate-200">
                  {category.subCategories.map(sub => {
                    const childParams = new URLSearchParams(search)
                    childParams.set("subCategory", sub._id)
                    return <li key={sub._id}><Link
                      to={{ pathname: `/category/products/${category._id}`, search: childParams.toString() }}
                      aria-current={category._id === activeCategory && sub._id === activeSubcategory ? "page" : undefined}
                      onClick={() => { close(); if (!mobile) trigger.current?.focus(); onSelect?.() }}
                      className="block max-md:flex max-md:min-h-11 max-md:items-center break-words rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-orange-50 aria-[current=page]:font-semibold"
                    >{sub.name}</Link></li>
                  })}
                </ul>}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
