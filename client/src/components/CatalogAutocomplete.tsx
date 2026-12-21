import { ListSkeleton } from "../loading/skeleton"
import { useEffect, useId, useRef, useState } from "react"
import type { KeyboardEvent } from "react"
import { Search } from "lucide-react"
import { matchPath, useLocation, useNavigate } from "react-router-dom"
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

export default function CatalogAutocomplete({ onSelect }: { onSelect: () => void }) {
  const [input, setInput] = useState("")
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [state, setState] = useState<SearchState | null>(null)
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const inputRef = useRef<HTMLInputElement>(null)
  const id = useId()
  const listId = `${id}-options`
  const query = input.trim()
  const expanded = open && query.length >= 2
  const results = state?.results ?? EMPTY

  useEffect(() => { inputRef.current?.focus() }, [])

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
    onSelect()
    navigate(destination(result))
  }

  function submitSearch() {
    if (!query) {
      inputRef.current?.focus()
      return
    }
    const listing = matchPath("/products", pathname) || matchPath("/category/products/:slug", pathname)
    const params = new URLSearchParams(listing ? search : "")
    params.set("q", query)
    params.delete("page")
    const target = (listing ? pathname : "/products") + "?" + params
    setOpen(false)
    setActive(-1)
    onSelect()
    if (target !== pathname + search) navigate(target)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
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
    <div className="relative min-w-0 flex-1">
      <label htmlFor={id} className="sr-only">Search products and categories</label>
      <form onSubmit={event => { event.preventDefault(); submitSearch() }}
        className="flex items-center rounded-full border border-gray-200 bg-white focus-within:border-orange-500 focus-within:ring-1 focus-within:ring-orange-500">
        <input ref={inputRef} id={id} role="combobox" type="search" autoComplete="off" maxLength={80}
          aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
          aria-activedescendant={expanded && results[active] ? `${listId}-${active}` : undefined}
          placeholder="Search…" value={input}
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
          className="h-10 min-w-0 flex-1 rounded-full bg-transparent pl-3 pr-2 text-sm text-gray-900 outline-none placeholder:text-gray-500"
        />
        <button
          type="submit"
          aria-label="Search catalog"
          onMouseDown={event => event.preventDefault()}
          className="m-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-[#292623] text-white transition-colors hover:bg-black focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
        >
          <Search size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </form>
      {expanded && (
        <div className="absolute inset-x-0 top-full z-40 mt-2 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg">
          <ul id={listId} role="listbox" aria-label="Catalog suggestions" aria-busy={!state}
            className="max-h-80 overflow-y-auto overscroll-contain">
            {results.map((result, index) => (
              <li id={`${listId}-${index}`} key={destination(result)} role="option"
                aria-selected={active === index}
                onMouseDown={event => event.preventDefault()}
                onClick={() => select(result)}
                className={`flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-orange-50 ${active === index ? "bg-orange-50" : ""}`}>
                {"thumbnail" in result && result.thumbnail &&
                  <img src={result.thumbnail} alt="" onError={event => { event.currentTarget.hidden = true }}
                    className="h-9 w-9 shrink-0 rounded object-cover" />}
                <div className="min-w-0 flex-1">
                  <div className="break-words text-sm font-semibold text-gray-900">{result.kind === "subcategory" ? `${result.detail} / ${result.name}` : result.name}</div>
                  <div className="text-xs text-gray-600">
                    {kindLabels[result.kind]}{result.kind === "product" && result.detail ? ` · ${result.detail}` : ""}
                  </div>
                </div>
                {result.kind === "product" &&
                  <span className="shrink-0 text-xs text-gray-700">₹{result.price.toLocaleString("en-IN")}</span>}
              </li>
            ))}
          </ul>
          {!state ? <ListSkeleton label="Searching catalog" count={2} /> : <div role="status" className={results.length ? "sr-only" : "px-4 py-3 text-sm text-gray-600"}>
            {state.error ? "Search is temporarily unavailable. Try again shortly."
              : !results.length ? "No products or categories found." : `${results.length} suggestions available.`}
          </div>}
        </div>
      )}
    </div>
  )
}
