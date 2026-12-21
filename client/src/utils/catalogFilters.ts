export const catalogId = (value: string | null | undefined) =>
  value && /^[a-f\d]{24}$/i.test(value) ? value.toLowerCase() : ""

export const MAX_CATALOG_PAGE = 10000

function price(value: string | null) {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 && number <= 100000000 ? number : 0
}

export function readCatalogFilters(slug: string | undefined, params: URLSearchParams) {
  const category = catalogId(slug) || catalogId(params.get("category"))
  const q = params.get("q")?.trim()
  const sort = params.get("sort")
  const candidatePage = Number(params.get("page"))
  const minprice = price(params.get("minprice"))
  const max = price(params.get("maxprice"))
  return {
    limit: 12,
    ...(q ? { q } : {}),
    slug: category,
    page: Number.isInteger(candidatePage) && candidatePage >= 1 && candidatePage <= MAX_CATALOG_PAGE ? candidatePage : 1,
    subCategory: category ? catalogId(params.get("subCategory")) : "",
    category: "",
    brand: [...new Set((params.get("brand") ?? "").split(",").map(value => value.trim())
      .filter(value => value.trim() && value.length <= 100))].sort().slice(0, 20),
    minprice,
    maxprice: max >= minprice ? max : 0,
    ...(minprice === 0 && /^0(?:\.0+)?$/.test(params.get("maxprice") ?? "") ? { freeOnly: true } : {}),
    sort: sort === "low" || sort === "high" || sort === "new" ? sort : "",
  }
}
