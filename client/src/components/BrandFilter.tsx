type BrandFilterProps = {
  brands: string[]
  selected: string[]
  onChange: (next: string[]) => void
}

const BrandFilter = ({ brands, selected, onChange }: BrandFilterProps) => {
  const handleChange = (item: string, checked: boolean) => {
    const next = checked
      ? [...selected, item]
      : selected.filter(b => b !== item)

    onChange(next)
  }

  return (
    <div>
      <h3 className="mb-3 font-semibold text-gray-900">Brand</h3>

      <ul className="max-h-56 space-y-3 overflow-y-auto pr-2">
        {brands.map(item => (
          <li key={item}>
            <label className="flex cursor-pointer items-center gap-3 text-sm text-gray-700">
              <input
                type="checkbox"
                value={item}
                checked={selected.includes(item)}
                disabled={!selected.includes(item) && selected.length >= 20}
                onChange={e => handleChange(item, e.target.checked)}
                className="h-4 w-4 rounded border-gray-300"
              />
              {item}
            </label>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default BrandFilter