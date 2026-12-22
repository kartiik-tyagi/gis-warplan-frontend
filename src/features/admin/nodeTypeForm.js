import { titleCase } from '../../shared/lib/titleCase'

export const LIMITS = {
  fields: 30,
  options: 40,
  parents: 40,
  sides: 80,
  services: 40,
  label: 80,
  key: 40,
  option: 40,
  code: 60,
  name: 120,
  description: 500,
  iconPath: 300,
}

/** Sentinel values for “all” in side/service multi-selects. Stored as empty for the API. */
export const ALL_SIDES = '__all_sides__'
export const ALL_SERVICES = '__all_services__'

export const ALL_SIDES_OPTION = Object.freeze({ id: ALL_SIDES, name: 'All Sides' })
export const ALL_SERVICES_OPTION = Object.freeze({ id: ALL_SERVICES, code: ALL_SERVICES, label: 'All Services' })

/**
 * Multi-select change for an “All …” option that is mutually exclusive with concrete picks.
 * Empty stored list means all (API / empty = all). UI shows the All sentinel when empty.
 */
export function resolveAllMultiChange(previousStored, nextIds, allToken) {
  const previous = Array.isArray(previousStored) ? previousStored.map(String) : []
  const next = (Array.isArray(nextIds) ? nextIds : []).map(String)
  const wasAll = previous.length === 0
  const pickedAll = next.includes(allToken)
  const concrete = next.filter((id) => id !== allToken)
  if (pickedAll && concrete.length === 0) return []
  if (pickedAll && concrete.length > 0) return wasAll ? concrete : []
  return concrete
}

/** Value shown in the multi-select: All token when stored list is empty. */
export function allMultiDisplayValue(storedIds, allToken) {
  const list = Array.isArray(storedIds) ? storedIds.map(String) : []
  return list.length ? list : [allToken]
}

function scopeIds(list) {
  return (Array.isArray(list) ? list : []).map(String).filter(Boolean)
}

/** Empty scope on the level or on the form means All, so the level stays available. */
function scopeOverlaps(levelScope, selected) {
  const scope = scopeIds(levelScope)
  const chosen = scopeIds(selected)
  if (!scope.length || !chosen.length) return true
  return scope.some((id) => chosen.includes(id))
}

/**
 * A level is offered when its sides overlap the form sides and its services overlap the form services.
 * Example: Blue + Land keeps levels for Blue (or all sides) and Land (or all services).
 */
export function levelFitsScope(level, sideIds, serviceIds) {
  if (!level) return false
  return scopeOverlaps(level.sides, sideIds) && scopeOverlaps(level.services, serviceIds)
}

export function levelsForScope(levels, sideIds, serviceIds) {
  return (Array.isArray(levels) ? levels : []).filter((row) => levelFitsScope(row, sideIds, serviceIds))
}

const KEY = /^[a-z][a-z0-9_]*$/
const CODE = /^[A-Za-z][A-Za-z0-9_]*$/
const PARENT = /^[A-Z][A-Z0-9_]*$/
const RESERVED = new Set(['id', 'parentid', 'nodetypeid', 'homesideid', 'name', 'iconpath', 'sourcenodeid'])
const MAPPED = /^(code|name|description|iconPath|properties|properties\.(root|parents|fields|sides|services|level|landUnitResources)|properties\.(parents|sides|services)\[\d+\]|properties\.fields\[\d+\](\.(key|label|type|required|options)(\[\d+\])?)?)$/

export function attributeKey(label) {
  const slug = String(label || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!slug) return ''
  const keyed = /^[a-z]/.test(slug) ? slug : `field_${slug}`
  return keyed.slice(0, LIMITS.key).replace(/_+$/g, '')
}

export function optionKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, LIMITS.option)
    .replace(/_+$/g, '')
}

export function optionLabel(value) {
  return String(value || '').replaceAll('_', ' ')
}

export function sidesOf(typeOrProps) {
  const source = typeOrProps?.properties || typeOrProps || {}
  const sides = source.sides
  if (!Array.isArray(sides) || !sides.length) return []
  return sides.map((id) => Number(id)).filter((id) => Number.isFinite(id))
}

/** Allowed Force service ids; empty = all. */
export function servicesOf(typeOrProps) {
  const source = typeOrProps?.properties || typeOrProps || {}
  const services = source.services
  if (!Array.isArray(services) || !services.length) return []
  const next = []
  services.forEach((item) => {
    const id = Number(item)
    if (Number.isFinite(id) && id > 0 && !next.includes(id)) next.push(id)
  })
  return next
}

/** Empty sides = all. */
export function sideAllowed(typeOrProps, sideId) {
  const sides = sidesOf(typeOrProps)
  if (!sides.length) return true
  if (sideId == null || sideId === '') return false
  return sides.some((id) => String(id) === String(sideId))
}

/** Empty services on either side = all (overlap). */
export function servicesOverlap(left, right) {
  const a = servicesOf(left)
  const b = servicesOf(right)
  if (!a.length || !b.length) return true
  return a.some((service) => b.includes(service))
}

/** Parent candidates for Orbatted To given this type's side/service scope. */
export function parentCandidates(catalogue, draft, currentId) {
  return (catalogue || []).filter((type) => {
    if (currentId != null && String(type.id) === String(currentId)) return false
    if (!sideScopesOverlap(draft, type)) return false
    if (!servicesOverlap(draft, type)) return false
    return true
  })
}

function sideScopesOverlap(draft, type) {
  const draftSides = Array.isArray(draft?.sideIds) ? draft.sideIds.map(Number).filter(Number.isFinite) : sidesOf(draft)
  const typeSides = sidesOf(type)
  if (!draftSides.length || !typeSides.length) return true
  return draftSides.some((id) => typeSides.some((other) => String(other) === String(id)))
}

/** Land unit resources are offered when services include Land, or when Services is All Services. */
export function landResourcesEligible(serviceIds, forceServices) {
  const selected = (serviceIds || []).map(String).filter(Boolean)
  if (!selected.length) return true
  const land = (forceServices || []).find((row) => String(row.label || '').trim().toLowerCase() === 'land')
  return Boolean(land) && selected.includes(String(land.id))
}

export function landUnitResourcesChecked(type, forceServices) {
  const services = servicesOf(type)
  if (!landResourcesEligible(services, forceServices)) return false
  const stored = type?.properties?.landUnitResources
  return typeof stored === 'boolean' ? stored : true
}

export function typeMatchesFilters(type, { sideIds = [], services = [], query = '' } = {}) {
  if (sideIds.length && !sideIds.some((id) => sideAllowed(type, id))) return false
  if (services.length) {
    const owned = servicesOf(type)
    if (owned.length && !services.some((service) => owned.includes(Number(service)))) return false
  }
  const needle = String(query || '').trim().toLowerCase()
  if (!needle) return true
  return String(type?.name || '').toLowerCase().includes(needle) || String(type?.code || '').toLowerCase().includes(needle)
}

export function parentNames(type) {
  const parents = type?.properties?.parents
  if (!Array.isArray(parents)) return []
  return parents.map((code) => optionLabel(String(code).toLowerCase()))
}

export function parentsLabel(type) {
  const names = parentNames(type)
  const root = Boolean(type?.properties?.root)
  const list = names.length > 3 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ')
  if (root && !names.length) return 'Root only'
  if (root) return `Root · ${list}`
  if (!names.length) return 'Any parent'
  return list
}

export function parentsDetail(type) {
  return parentsLabel(type)
}

export function fieldsLabel(type) {
  const count = Array.isArray(type?.properties?.fields) ? type.properties.fields.length : 0
  if (!count) return 'No attributes'
  if (count === 1) return '1 attribute'
  return `${count} attributes`
}

export function fieldsDetail(type) {
  const fields = Array.isArray(type?.properties?.fields) ? type.properties.fields : []
  if (!fields.length) return 'No attributes'
  return fields.map((field) => field?.label || field?.key).filter(Boolean).join(', ')
}

export function blankAttribute(localId) {
  return {
    localId,
    key: '',
    label: '',
    type: 'text',
    required: false,
    options: [],
    keyTouched: false,
    optionWarning: '',
  }
}

export function formFromProperties(properties) {
  const source = properties && typeof properties === 'object' ? properties : {}
  const fields = Array.isArray(source.fields) ? source.fields : []
  return {
    root: Boolean(source.root),
    parentCodes: Array.isArray(source.parents)
      ? source.parents.map((code) => String(code).trim().toUpperCase()).filter(Boolean)
      : [],
    sideIds: sidesOf(source).map(String),
    serviceCodes: servicesOf(source).map(String),
    levelId: source.level != null && String(source.level) !== '' ? String(source.level) : '',
    landUnitResources: typeof source.landUnitResources === 'boolean' ? source.landUnitResources : true,
    fields: fields.map((field, index) => ({
      localId: `loaded-${index}-${field?.key || 'field'}`,
      key: typeof field?.key === 'string' ? field.key : '',
      label: typeof field?.label === 'string' ? field.label : '',
      type: field?.type === 'number' || field?.type === 'choice' ? field.type : 'text',
      required: Boolean(field?.required),
      options: Array.isArray(field?.options) ? field.options.map((option) => optionKey(String(option))).filter(Boolean) : [],
      keyTouched: true,
      optionWarning: '',
    })),
  }
}

/** Builds properties for save. Pass existingFields to preserve DB attributes when the UI no longer edits them. */
export function propertiesFromForm({ root, parentCodes, sideIds, serviceCodes, levelId, fields, existingFields, landUnitResources }) {
  const sourceFields = fields != null ? fields : existingFields
  const properties = {
    root: Boolean(root),
    fields: Array.isArray(sourceFields)
      ? sourceFields.map((field) => {
        if (field?.key != null && field?.label != null && field?.type) {
          const item = {
            key: String(field.key || '').trim().toLowerCase(),
            label: String(field.label || '').trim().replace(/\s+/g, ' '),
            type: field.type,
            required: Boolean(field.required),
          }
          if (field.type === 'choice') item.options = field.options || []
          return item
        }
        return field
      }).filter((field) => field && field.key)
      : [],
  }
  if (parentCodes?.length) properties.parents = parentCodes
  const sides = (sideIds || []).map((id) => Number(id)).filter((id) => Number.isFinite(id))
  if (sides.length) properties.sides = sides
  const services = (serviceCodes || []).map((code) => Number(code)).filter((id) => Number.isFinite(id) && id > 0)
  if (services.length) properties.services = services
  const level = Number(levelId)
  if (levelId != null && String(levelId) !== '' && Number.isFinite(level) && level > 0) properties.level = level
  if (typeof landUnitResources === 'boolean') properties.landUnitResources = landUnitResources
  return properties
}

export function validateNodeType(input) {
  const errors = {}
  const code = String(input.code || '').trim()
  const name = String(input.name || '').trim()
  const description = String(input.description || '')
  const iconPath = String(input.iconPath || '')
  // Create: code is auto-generated server-side. Edit: code is read-only and already set.
  if (!input.isNew) {
    if (!code) errors.code = 'Enter a code.'
    else if (code.length > LIMITS.code) errors.code = `Code must be ${LIMITS.code} characters or fewer.`
    else if (!CODE.test(code)) errors.code = 'Use a letter, then letters, numbers, or underscores.'
  } else if (code) {
    if (code.length > LIMITS.code) errors.code = `Code must be ${LIMITS.code} characters or fewer.`
    else if (!CODE.test(code)) errors.code = 'Use a letter, then letters, numbers, or underscores.'
    else if (input.catalogueReady && takenCode(input, code)) errors.code = 'A node type with this code already exists.'
  }
  if (!name) errors.name = 'Enter a name.'
  else if (name.length > LIMITS.name) errors.name = `Name must be ${LIMITS.name} characters or fewer.`
  if (description.trim().length > LIMITS.description) {
    errors.description = `Description must be ${LIMITS.description} characters or fewer.`
  }
  if (iconPath.length > LIMITS.iconPath) errors.iconPath = `Symbol path must be ${LIMITS.iconPath} characters or fewer.`

  const parentCodes = input.parentCodes || []
  const own = code.toUpperCase()
  if (parentCodes.length > LIMITS.parents) errors['properties.parents'] = `Choose at most ${LIMITS.parents} parents.`
  const seenParents = new Set()
  parentCodes.forEach((parent, index) => {
    const path = `properties.parents[${index}]`
    if (!parent || parent.length > LIMITS.code || !PARENT.test(parent)) {
      errors[path] = 'Use a letter, then letters, numbers, or underscores.'
      return
    }
    if (own && parent === own) {
      errors[path] = 'A type cannot list itself as a parent.'
      return
    }
    if (input.catalogueReady && !knownCode(input, parent)) {
      errors[path] = 'No node type uses this code.'
      return
    }
    if (seenParents.has(parent)) {
      errors[path] = 'This parent is listed more than once.'
      return
    }
    seenParents.add(parent)
  })

  const sideIds = input.sideIds || []
  if (sideIds.length > LIMITS.sides) errors['properties.sides'] = `Choose at most ${LIMITS.sides} sides.`
  const seenSides = new Set()
  sideIds.forEach((raw, index) => {
    const path = `properties.sides[${index}]`
    const id = Number(raw)
    if (!Number.isFinite(id)) {
      errors[path] = 'Each side must be a numeric id.'
      return
    }
    if (input.sidesReady && !(input.knownSideIds || []).some((known) => String(known) === String(id))) {
      errors[path] = 'This side is no longer available. Replace it or choose All Sides.'
      return
    }
    if (seenSides.has(String(id))) {
      errors[path] = 'This side is listed more than once.'
      return
    }
    seenSides.add(String(id))
  })

  const serviceCodes = input.serviceCodes || []
  if (serviceCodes.length > LIMITS.services) errors['properties.services'] = `Choose at most ${LIMITS.services} services.`
  const seenServices = new Set()
  serviceCodes.forEach((raw, index) => {
    const path = `properties.services[${index}]`
    const id = Number(raw)
    if (!Number.isFinite(id) || id <= 0) {
      errors[path] = 'Each service must be a numeric id.'
      return
    }
    if (input.servicesReady && !(input.knownServiceIds || []).some((known) => String(known) === String(id))) {
      errors[path] = 'This Force service is no longer available. Replace it or choose All Services.'
      return
    }
    if (seenServices.has(String(id))) {
      errors[path] = 'This service is listed more than once.'
      return
    }
    seenServices.add(String(id))
  })

  const levelId = input.levelId
  if (levelId == null || String(levelId) === '') {
    errors['properties.level'] = input.levelsEmpty
      ? 'Create a Unit Level Type first.'
      : input.levelsReady && !(input.levelChoices || []).length
        ? 'No levels for this side and Force service.'
        : 'Choose a Level.'
  } else {
    const level = Number(levelId)
    if (!Number.isFinite(level) || level <= 0) errors['properties.level'] = 'Choose a valid level.'
    else if (input.levelsReady && (input.levelChoices || []).length
      && !(input.levelChoices || []).some((row) => String(row.id) === String(levelId))) {
      errors['properties.level'] = 'Choose a Level that matches this side and Force service.'
    }
  }

  // Attributes are catalogue-owned (CSV/DB); the admin form no longer edits them.
  return Object.fromEntries(Object.entries(errors).map(([key, message]) => [key, titleCase(message)]))
}

export function commitOptions(rawList) {
  const options = []
  let warning = ''
  const parts = []
  ;(rawList || []).forEach((raw) => {
    String(raw).split(/[,;\n]/).forEach((part) => parts.push(part))
  })
  for (const raw of parts) {
    const key = optionKey(raw)
    if (!String(raw || '').trim()) continue
    if (!key) {
      warning = 'Use letters or numbers for each option.'
      continue
    }
    if (options.includes(key)) {
      warning = 'This option is listed more than once.'
      continue
    }
    if (options.length >= LIMITS.options) {
      warning = `An attribute can have at most ${LIMITS.options} options.`
      break
    }
    options.push(key)
  }
  return { options, warning }
}

export function firstError(errors, base) {
  if (!errors) return ''
  if (errors[base]) return errors[base]
  const match = Object.keys(errors).find((key) => key.startsWith(`${base}[`) || key.startsWith(`${base}.`))
  return match ? errors[match] : ''
}

export function unmappedErrors(errors) {
  return Object.entries(errors || {}).filter(([key]) => !MAPPED.test(key))
}

export function holdersOf(rows, target) {
  if (!target?.code) return []
  return (rows || []).filter(
    (row) => row.id !== target.id && Array.isArray(row.properties?.parents) && row.properties.parents.includes(target.code),
  )
}

function takenCode(input, code) {
  const own = code.toUpperCase()
  return (input.catalogue || []).some((type) => String(type.code).toUpperCase() === own && String(type.id) !== String(input.currentId ?? ''))
}

function knownCode(input, code) {
  return (input.catalogue || []).some((type) => String(type.code).toUpperCase() === code && String(type.id) !== String(input.currentId ?? ''))
}
