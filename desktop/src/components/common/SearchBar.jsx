export default function SearchBar({ value, onChange, placeholder = 'Search…' }) {
  return (
    <label className="search-bar">
      <span aria-hidden="true">⌕</span>
      <span className="sr-only">Search</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
      {value && <button type="button" onClick={() => onChange('')} aria-label="Clear search">×</button>}
    </label>
  )
}
