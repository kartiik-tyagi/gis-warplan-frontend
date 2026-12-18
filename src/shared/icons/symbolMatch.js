import { listAssets } from '../api/assets'
import { sortAlpha } from '../lib/alphaSort'

/** Same file-name cleanup the asset store applies on upload. */
export function sanitizeSymbolName(name) {
  let value = String(name || '').trim()
  value = value.replace(/[\\/]+/g, '')
  value = value.replace(/[^A-Za-z0-9._ -]/g, '_')
  return value
}

/** Expected Symbols file for a node type name, or empty when the name is blank. */
export function expectedSymbolFile(nodeName) {
  const base = sanitizeSymbolName(nodeName)
  if (!base || base === '.' || base === '..') return ''
  return base.toLowerCase().endsWith('.svg') ? base : `${base}.svg`
}

function isSvgSymbol(file) {
  const original = String(file?.name || '')
  const path = String(file?.path || '')
  return original.toLowerCase().endsWith('.svg') || path.toLowerCase().endsWith('.svg')
}

/** First Symbols file whose uploaded name matches, then the earliest storage path. */
export function matchingSymbol(files, expectedName) {
  const want = String(expectedName || '').trim().toLowerCase()
  if (!want) return null
  const hits = (Array.isArray(files) ? files : [])
    .filter((file) => isSvgSymbol(file) && String(file?.name || '').trim().toLowerCase() === want)
    .sort((left, right) => String(left.path || '').localeCompare(String(right.path || '')))
  return hits[0] || null
}

async function symbolsFor(query) {
  try {
    const rows = await listAssets('icon', query)
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}

/** Registers files copied into a side or Shared folder while the application is already running. */
async function refreshSymbolCatalog() {
  try {
    await listAssets('icon', { refresh: true })
  } catch {
    // A failed scan still lets the lookup read symbols already registered.
  }
}

/**
 * Finds a symbol for a node type name.
 * Selected country sides are searched A to Z, then Shared. An empty side list means every country side.
 * A missing file or a failed list returns an empty path.
 */
export async function findMatchingSymbol({ name, sideIds, sides }) {
  const expected = expectedSymbolFile(name)
  if (!expected) return ''
  await refreshSymbolCatalog()
  const countrySides = sortAlpha(
    (Array.isArray(sides) ? sides : []).filter((side) => side && side.kind !== 'alliance'),
    (side) => side.name,
  )
  const selected = Array.isArray(sideIds) ? sideIds.map(String).filter(Boolean) : []
  const searchSides = selected.length
    ? countrySides.filter((side) => selected.includes(String(side.id)))
    : countrySides
  for (const side of searchSides) {
    const hit = matchingSymbol(await symbolsFor({ sideId: side.id }), expected)
    if (hit?.path) return hit.path
  }
  const shared = matchingSymbol(await symbolsFor({ shared: true }), expected)
  return shared?.path || ''
}
