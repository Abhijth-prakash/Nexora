import { ListSkeleton } from "../loading/skeleton"
import { useEffect, useState } from 'react'
import { useAppDispatch, useAppSelector } from '../redux/hooks'
import { getCategoryTree } from '../redux/features/productSlice'

type CategorySidebarProps = {
  category: string
  subCategory: string
  onSelect: (category: string, subCategory?: string) => void
}

const CategorySidebar = ({ category, subCategory, onSelect }: CategorySidebarProps) => {
  const dispatch = useAppDispatch()
  const categoryTree = useAppSelector(state => state.productData.categoryTree)
  const [categoriesReady, setCategoriesReady] = useState(false)

  useEffect(() => {
    void dispatch(getCategoryTree()).finally(() => setCategoriesReady(true))
  }, [dispatch])

  return (
    <div className="w-full rounded-lg border border-gray-200 bg-white p-4">
      <h2 className="mb-3 px-1 text-sm font-semibold text-gray-900">Categories</h2>

      {!categoriesReady && !categoryTree.length && <ListSkeleton label="Loading category filters" count={3} />}
      <ul className="space-y-1">
        <li>
          <button type="button" aria-pressed={!category} onClick={() => onSelect("")}
            className="w-full rounded-md px-3 py-2 text-left text-xs text-gray-700 hover:bg-gray-50">
            All products
          </button>
        </li>
        {categoryTree.map(c => {
          const isActive = category === c._id

          return (
            <li key={c._id}>
              <button
                type="button"
                onClick={() => onSelect(c._id)}
                aria-expanded={c.subCategories.length ? isActive : undefined}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs transition-colors ${
                  isActive
                    ? 'bg-red-50 font-semibold text-red-600'
                    : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                <span className="truncate">{c.name}</span>
                <span
                  className={`ml-2 text-gray-400 transition-transform ${
                    isActive ? 'rotate-90 text-red-500' : ''
                  }`}
                >
                  ›
                </span>
              </button>

              {/* subcategories of the active category */}
              {isActive && c.subCategories.length > 0 && (
                <ul className="mb-1 ml-3 mt-1 space-y-0.5 border-l border-gray-200 pl-3">
                  {c.subCategories.map(s => (
                    <li key={s._id}>
                      <button
                        type="button"
                        onClick={() => onSelect(c._id, s._id)}
                        aria-pressed={subCategory === s._id}
                        className={`w-full rounded px-2 py-1.5 text-left text-xs transition-colors ${
                          subCategory === s._id
                            ? 'font-semibold text-red-600'
                            : 'text-gray-600 hover:text-red-600'
                        }`}
                      >
                        {s.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export default CategorySidebar