import { useEffect, useId, useState } from "react"
import type { KeyboardEvent } from "react"
import { Search } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { useAppDispatch } from "../redux/hooks"
import { resetFilters } from "../redux/features/productSlice"
import { CatalogSearchApi } from "../utils/api"
import type { CatalogSuggestion } from "../utils/apiTypes"

type SearchState = { results: CatalogSuggestion[]; error: boolean }

const EMPTY: CatalogSuggestion[] = []
const kindLabels = { product: "Product", category: "Category", subcategory: "Subcategory" }

function destination(suggestion: CatalogSuggestion) {
  if (suggestion.kind === "product") {
    const query = suggestion.variantId ? "?" + new URLSearchParams({ variant: suggestion.variantId }) : ""
    return `/product/${suggestion.productId}${query}`
  }
  const query = suggestion.kind === "subcategory"
    ? "?" + new URLSearchParams({ subCategory: suggestion.subCategoryId })
    : ""
  return `/category/products/${suggestion.categoryId}${query}`
}

export default function CatalogAutocomplete() {
  const [input, setInput] = useState("")
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [state, setState] = useState<SearchState | null>(null)
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const id = useId()
  const listId = `${id}-options`
  const query = input.trim()
  const expanded = open && query.length >= 2
  const results = state?.results ?? EMPTY

  useEffect(() => {
    if (!expanded) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void CatalogSearchApi.suggest(query, controller.signal).then(
        results => {
          if (!controller.signal.aborted) setState({ results, error: false })
        },
        () => {
          if (!controller.signal.aborted) setState({ results: [], error: true })
        },
      )
    }, 250)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [expanded, query])

  useEffect(() => {
    if (expanded && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" })
  }, [active, expanded, listId])

  function select(result: CatalogSuggestion) {
    setOpen(false)
    if (result.kind !== "product") dispatch(resetFilters())
    navigate(destination(result))
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === "Escape" && open) {
      event.preventDefault()
      setActive(-1)
      setOpen(false)
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (query.length < 2) return
      event.preventDefault()
      setOpen(true)
      if (!results.length) return
      setActive(index => event.key === "ArrowDown"
        ? (index + 1) % results.length
        : (index <= 0 ? results.length - 1 : index - 1))
    } else if (event.key === "Enter" && expanded && results[active]) {
      event.preventDefault()
      select(results[active])
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-5">
      <div className="relative">
        <label htmlFor={id} className="sr-only">Search products and categories</label>
        <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-3.5 h-5 w-5 text-gray-500" />
        <input id={id} role="combobox" type="search" autoComplete="off" maxLength={80}
          aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
          aria-activedescendant={expanded && results[active] ? `${listId}-${active}` : undefined}
          placeholder="Search products and categories" value={input}
          onChange={event => {
            if (event.target.value.trim() !== query) {
              setState(null)
              setActive(-1)
            }
            setInput(event.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => { setOpen(false); setActive(-1) }}
          onKeyDown={handleKeyDown}
          className="h-12 w-full rounded-xl border border-gray-300 bg-white pl-12 pr-4 text-sm text-gray-900 focus:border-orange-500 focus:outline-2 focus:outline-orange-500"
        />
        {expanded && (
          <div className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg">
            <ul id={listId} role="listbox" aria-label="Catalog suggestions" aria-busy={!state}
              className="max-h-80 overflow-y-auto overscroll-contain">
              {results.map((result, index) => (
                <li id={`${listId}-${index}`} key={destination(result)} role="option"
                  aria-selected={active === index}
                  onMouseDown={event => event.preventDefault()}
                  onMouseMove={() => setActive(index)}
                  onClick={() => select(result)}
                  className={`flex cursor-pointer items-center gap-3 px-4 py-3 ${active === index ? "bg-orange-50" : ""}`}>
                  {"thumbnail" in result && result.thumbnail &&
                    <img src={result.thumbnail} alt="" onError={event => { event.currentTarget.hidden = true }}
                      className="h-9 w-9 shrink-0 rounded object-cover" />}
                  <div className="min-w-0 flex-1">
                    <div className="break-words text-sm font-semibold text-gray-900">{result.name}</div>
                    <div className="text-xs text-gray-600">
                      {kindLabels[result.kind]}{"detail" in result && result.detail ? ` · ${result.detail}` : ""}
                    </div>
                  </div>
                  {result.kind === "product" &&
                    <span className="shrink-0 text-xs text-gray-700">₹{result.price.toLocaleString("en-IN")}</span>}
                </li>
              ))}
            </ul>
            <div role="status" className={results.length ? "sr-only" : "px-4 py-3 text-sm text-gray-600"}>
              {!state ? "Searching…" : state.error ? "Search is temporarily unavailable. Try again shortly."
                : !results.length ? "No products or categories found." : `${results.length} suggestions available.`}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
