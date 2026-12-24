import { SlidersHorizontal } from "lucide-react"
import { useMobile } from "../../utils/useMobile"
import MobileFilterSheet from "../../components/MobileFilterSheet"
import WishlistButton from "../../components/WishlistButton"
import ProductImage from "../../components/ProductImage";
import { ProductCardsSkeleton } from "../../loading/skeleton"

import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAppDispatch, useAppSelector } from '../../redux/hooks'
import { getProducts, productRequestKey } from '../../redux/features/productSlice'

import CategorySidebar from '../../components/CategorySidebar'
import BrandFilter from '../../components/BrandFilter'
import PriceRangeFilter from '../../components/PriceRangeFilter'

import { ProductApi, type CatalogFacets } from "../../utils/api"
import ProductRating from "../../components/ProductRating"
import { MAX_CATALOG_PAGE, readCatalogFilters } from '../../utils/catalogFilters'

const ProductList = () => {
    const { slug } = useParams()
    const dispatch = useAppDispatch()
    const navigate = useNavigate()
    const location = useLocation()
    const [searchParams] = useSearchParams()
    const filters = useMemo(() => readCatalogFilters(slug, searchParams), [slug, searchParams])
    const { page, sort, brand, minprice, maxprice, subCategory } = filters
    const { products: storedProducts, productsKey, productsFailure, categoryTree } =
        useAppSelector(state => state.productData)
    const key = productRequestKey(filters)
    const hasResults = productsKey === key
    const products = hasResults ? storedProducts : []
    const failure = productsFailure?.key === key ? productsFailure.message : null
    const mobile = useMobile()
    const [sheetKey, setSheetKey] = useState<string>()
    const sheetOpen = sheetKey === location.key
    // Pending choices belong to this history entry. Only Apply changes the catalogue URL.
    const [selection, setSelection] = useState<{ key: string; slug: string; subCategory: string; brand: string[] }>()
    const pending = mobile && selection?.key === location.key ? selection : {
        key: location.key, slug: filters.slug, subCategory, brand,
    }
    const scopeKey = `${pending.slug}:${pending.subCategory}`
    const activeCount = Number(!!filters.slug) + Number(!!subCategory) + brand.length + Number(!!(minprice || maxprice || filters.freeOnly))
    const [facets, setFacets] = useState<{ scope: string; data: CatalogFacets }>()
    const [facetError, setFacetError] = useState<string>()
    const [facetRetry, setFacetRetry] = useState(0)
    const currentFacets = facets?.scope === scopeKey ? facets.data : undefined
    const floor = currentFacets?.minPrice ?? 0
    const ceiling = currentFacets?.maxPrice ?? floor
    const clamp = (value: number) => Math.min(ceiling, Math.max(floor, value))
    const [priceDraft, setPriceDraft] = useState<{ key: string; minPrice?: number; maxPrice?: number }>()
    const priceKey = mobile ? `mobile-${location.key}` : location.key
    const draft = priceDraft?.key === priceKey ? priceDraft : null
    const priceRange = {
        minPrice: clamp(draft ? draft.minPrice ?? floor : minprice),
        maxPrice: clamp(draft ? draft.maxPrice ?? ceiling : filters.freeOnly ? 0 : maxprice || ceiling),
    }

    useEffect(() => {
        void dispatch(getProducts(filters))
    }, [dispatch, filters])

    useEffect(() => {
        let active = true
        setFacetError(undefined)
        void ProductApi.getCatalogFacets(pending.slug, pending.subCategory).then(data => {
            if (active) setFacets({ scope: scopeKey, data })
        }, () => {
            if (active) setFacetError(scopeKey)
        })
        return () => { active = false }
    }, [pending.slug, pending.subCategory, scopeKey, facetRetry])

    const navigateFilters = (path: string, changes: Record<string, string>) => {
        const params = new URLSearchParams(searchParams)
        for (const [name, value] of Object.entries(changes)) {
            if (value) params.set(name, value)
            else params.delete(name)
        }
        if (path !== location.pathname || params.toString() !== searchParams.toString()) {
            navigate({ pathname: path, search: params.toString() })
        }
    }

    const updateFilters = (changes: Record<string, string>) =>
        navigateFilters(location.pathname, { ...changes, page: "" })

    const selectCategory = (category: string, subcategory = "") =>
        navigateFilters(category ? `/category/products/${category}` : "/products",
            { category: "", subCategory: subcategory, page: "" })

    const changePage = (next: number) =>
        navigateFilters(location.pathname, { page: next > 1 ? String(next) : "" })

    const resetPrice = () => {
        setPriceDraft(undefined)
        updateFilters({ minprice: "", maxprice: "" })
    }

    const applySheet = () => {
        const changes = { category: "", subCategory: pending.subCategory, brand: pending.brand.join(","), page: "" }
        const price: Record<string, string> = draft ? {
            minprice: draft.minPrice?.toString() ?? "",
            maxprice: draft.maxPrice?.toString() ?? "",
        } : {}
        setSheetKey(undefined)
        navigateFilters(pending.slug ? `/category/products/${pending.slug}` : "/products", { ...changes, ...price })
    }

    const currentCategory = categoryTree.find(category => category._id === filters.slug)
    const title = currentCategory?.subCategories.find(item => item._id === subCategory)?.name
        ?? currentCategory?.name ?? 'Products'
    const isEmpty = hasResults && products.length === 0
    const isLoadingFirst = !hasResults && !failure
    const isLastPage = products.length < filters.limit || page >= MAX_CATALOG_PAGE

    const productList = products.map(item => (
        <li key={item._id} className="relative max-md:min-w-0">
            <div className="absolute right-3 top-3 z-10">
              <WishlistButton productId={item._id} variantId={item.catalogVariantId} name={item.name} />
            </div>
            <Link
                to={`/product/${item._id}${item.catalogVariantId ? `?variant=${item.catalogVariantId}` : ""}`}
                className="group relative block overflow-hidden max-md:h-full rounded-lg border border-gray-200 bg-white transition-shadow duration-300 hover:shadow-md"
            >
                <div className="m-2 flex max-md:aspect-square md:h-56 items-center justify-center overflow-hidden rounded-md bg-gray-100">
                    <ProductImage
                        src={item.images?.[0]}
                        alt={item.name}
                        className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-105"
                    />
                </div>

                <div className="space-y-1 px-3 pb-3 pt-1 max-md:px-2 max-md:[overflow-wrap:anywhere]">
                    <h3 className="truncate text-xs font-semibold text-gray-900">
                        {item.name}
                    </h3>

                    <p className="text-sm font-semibold text-red-600">
                        ₹{item.catalogPrice ?? item.price}
                    </p>

                    <div className="flex items-center gap-1 max-md:[&>span]:flex-wrap">
                        <ProductRating rating={item.rating} count={item.numReviews} />
                    </div>
                </div>
            </Link>
        </li>
    ))

    const filterControls = <>
        <CategorySidebar category={pending.slug} subCategory={pending.subCategory}
            onSelect={mobile ? (slug, subCategory = "") => {
                setSelection({ ...pending, slug, subCategory })
            } : selectCategory} />

        <div className="space-y-5 rounded-lg border border-gray-200 bg-white p-4">
            {!mobile && <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-gray-900">Filters</h2>
                <Link to="/products" className="text-xs text-gray-600 hover:text-red-700">Clear all</Link>
            </div>}

            {currentFacets?.maxPrice != null && <PriceRangeFilter
                floor={floor}
                ceiling={ceiling}
                minPrice={priceRange.minPrice}
                maxPrice={priceRange.maxPrice}
                onChange={range => setPriceDraft({
                    key: priceKey,
                    // Unbounded ends follow the available range when switching categories.
                    minPrice: range.minPrice > floor ? range.minPrice : undefined,
                    maxPrice: range.maxPrice < ceiling ? range.maxPrice : undefined,
                })}
            />}
            {facetError === scopeKey && <button type="button" onClick={() => setFacetRetry(value => value + 1)}>Retry loading filters</button>}

            {!mobile && <div className="flex gap-2">
                <button
                    type="button"
                    disabled={currentFacets?.maxPrice == null}
                    onClick={() => updateFilters({
                        minprice: priceRange.minPrice > floor ? String(priceRange.minPrice) : "",
                        maxprice: priceRange.maxPrice < ceiling ? String(priceRange.maxPrice) : "",
                    })}
                    className="flex-1 rounded-md bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700"
                >
                    Apply
                </button>

                <button
                    type="button"
                    onClick={resetPrice}
                    className="flex-1 rounded-md border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100"
                >
                    Reset
                </button>
            </div>}

            <BrandFilter brands={[...new Set([...(currentFacets?.brands ?? []), ...pending.brand])]} selected={pending.brand}
                onChange={next => mobile ? setSelection({ ...pending, brand: next }) : updateFilters({ brand: next.join(",") })} />
        </div>
    </>

    return (
        <div className="w-full px-4 py-6 sm:px-6 lg:px-16">
            {/* Breadcrumb */}
            <p className="mb-2 text-xs text-gray-500 max-md:[overflow-wrap:anywhere]">
                <Link to="/" className="hover:text-red-600">
                    Home
                </Link>
                {' / '}
                <span className="text-red-600">{title}</span>
            </p>

            {/* Heading and sort */}
            <div className="mb-5 flex flex-col gap-4 md:flex-row md:items-end md:justify-between max-md:gap-2 max-md:mb-3">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 max-md:[overflow-wrap:anywhere]">
                        {title}
                    </h1>

                    <p className="mt-1 text-xs text-gray-500 max-md:hidden">
                        {isEmpty
                            ? 'No results'
                            : `Showing ${products.length} results on page ${page}`}
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    {mobile && <>
                        <button type="button" aria-haspopup="dialog" aria-expanded={sheetOpen}
                            onClick={() => setSheetKey(location.key)}
                            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-gray-200 px-2.5 text-sm font-semibold">
                            <SlidersHorizontal size={16} aria-hidden /> Filter
                            {activeCount > 0 && <span className="rounded-full bg-orange-50 px-1.5 text-xs text-orange-800">{activeCount}</span>}
                        </button>
                        <span className="ml-auto shrink-0 text-xs text-gray-600" aria-live="polite">
                            {isLoadingFirst ? "Loading…" : failure ? "" : `${products.length} ${products.length === 1 ? "result" : "results"}`}
                        </span>
                    </>}
                    <label htmlFor="sort" className="text-xs text-gray-500 max-md:sr-only">
                        Sort by:
                    </label>

                    <select
                        id="sort"
                        value={sort}
                        onChange={e => updateFilters({ sort: e.target.value })}
                        className="max-md:h-11 max-md:min-w-0 max-md:w-28 max-md:px-1 max-md:text-base rounded-md border border-gray-300 bg-white px-3 py-2 text-xs text-gray-800 outline-none focus:border-red-500"
                    >
                        <option value="">{mobile ? "Sort by" : "Default"}</option>
                        <option value="low">{mobile ? "Low first" : "Price: Low to High"}</option>
                        <option value="high">{mobile ? "High first" : "Price: High to Low"}</option>
                        <option value="new">Newest</option>
                    </select>
                </div>
            </div>

            {/* Main layout */}
            <div className="flex w-full flex-col gap-6 md:flex-row">
                {/* Sidebar */}
                {mobile ? sheetOpen && (
                    <MobileFilterSheet onClose={() => setSheetKey(undefined)} onApply={applySheet}
                        onClear={() => {
                            setPriceDraft({ key: priceKey })
                            setSelection({ key: location.key, slug: "", subCategory: "", brand: [] })
                        }}>
                        {filterControls}
                    </MobileFilterSheet>
                ) : <aside className="w-full shrink-0 space-y-4 md:w-64 xl:w-72">
                    {filterControls}
                </aside>}

                {/* Products */}
                <main className="min-w-0 flex-1">
                    {isLoadingFirst ? (
                        <ProductCardsSkeleton count={8} imageClassName="max-md:aspect-square md:h-56 w-full" className="grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" />
                    ) : failure && !hasResults ? (
                        <div className="rounded-lg border border-gray-200 bg-white p-8 text-center">
                            <p role="alert" className="text-sm text-red-700">{failure}</p>
                            <button type="button" className="mt-3 text-sm font-semibold underline"
                                onClick={() => dispatch(getProducts(filters))}>Try again</button>
                        </div>
                    ) : isEmpty ? (
                        <div className="flex flex-col items-center justify-center rounded-lg border border-gray-200 bg-white px-6 py-20 text-center">
                            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-50">
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    strokeWidth={1.5}
                                    stroke="currentColor"
                                    className="h-8 w-8 text-red-500"
                                >
                                    <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        d="m21 21-5.2-5.2m0 0A7.5 7.5 0 1 0 5.2 5.2a7.5 7.5 0 0 0 10.6 10.6Z"
                                    />
                                </svg>
                            </div>

                            <h2 className="text-lg font-semibold text-gray-900">
                                No products found
                            </h2>

                            <p className="mt-1 max-w-xs text-sm text-gray-500">
                                We couldn't find anything that matches your
                                filters. Try changing the category, brand or
                                price range.
                            </p>

                            <div className="mt-5 flex flex-wrap justify-center gap-3">
                                {page > 1 && (
                                    <button
                                        type="button"
                                        onClick={() => changePage(page - 1)}
                                        className="rounded-md border border-gray-300 bg-white px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100"
                                    >
                                        ← Previous page
                                    </button>
                                )}

                                <button
                                    type="button"
                                    onClick={resetPrice}
                                    className="rounded-md bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
                                >
                                    Reset price
                                </button>
                            </div>
                        </div>
                    ) : (
                        <>
                            <ul className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-3 2xl:grid-cols-4">
                                {productList}
                            </ul>

                            {/* Pagination */}
                            <div className="mt-8 flex items-center justify-center gap-3 text-xs max-md:[&_button]:min-h-11">
                                <button
                                    type="button"
                                    onClick={() => changePage(page - 1)}
                                    disabled={page === 1}
                                    className="text-gray-600 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    ← Previous
                                </button>

                                <span className="flex h-7 w-7 items-center justify-center rounded bg-red-700 font-medium text-white">
                                    {page}
                                </span>

                                <button
                                    type="button"
                                    onClick={() => changePage(page + 1)}
                                    disabled={isLastPage}
                                    className="text-gray-600 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    Next →
                                </button>
                            </div>
                        </>
                    )}
                </main>
            </div>
        </div>
    )
}

export default ProductList
