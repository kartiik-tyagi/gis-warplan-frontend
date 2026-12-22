import { useEffect, useState } from 'react'
import { get } from '../api/http'
import { EMPTY_LIST } from '../lib/empty'
import { SearchSelect } from './SearchSelect'

function parseIds(value) {
  if (Array.isArray(value)) return value.map((id) => String(id)).filter(Boolean)
  return String(value || '').split(/[,;\s]+/).map((id) => id.trim()).filter(Boolean)
}

/** Multi-select of sides. Empty means the layer or group is available to every side. */
export function SideMultiSelect({ value, onChange, error, helperText }) {
  const [sides, setSides] = useState(EMPTY_LIST)
  useEffect(() => {
    let live = true
    get('/sides').then((rows) => {
      if (live) setSides(Array.isArray(rows) ? rows : EMPTY_LIST)
    }).catch(() => {
      if (live) setSides(EMPTY_LIST)
    })
    return () => { live = false }
  }, [])

  const selected = parseIds(value)
  const known = new Set(sides.map((side) => String(side.id)))
  const options = [
    ...sides.map((side) => ({ id: String(side.id), name: side.name || side.code || String(side.id) })),
    ...selected.filter((id) => !known.has(id)).map((id) => ({ id, name: `Unavailable side ${id}` })),
  ]

  return (
    <SearchSelect
      size="small"
      multiple
      label="Sides"
      options={options}
      value={selected}
      onChange={(ids) => onChange((ids || []).map(String).join(','))}
      error={Boolean(error)}
      helperText={helperText || 'Leave empty to allow every side.'}
      getOptionLabel={(side) => side.name}
      getOptionValue={(side) => side.id}
    />
  )
}
