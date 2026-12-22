import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Box, Stack, TextField, Typography } from '@mui/material'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import { CreateAction } from '../../shared/ui/CreateAction'
import { EntityCard } from '../../shared/ui/EntityCard'
import { IconAction } from '../../shared/ui/IconAction'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { del, get, post, put } from '../../shared/api/http'
import { listEnumChoices, sortEnumChoices } from '../../shared/api/enumChoices'
import { EnumChoiceField } from '../../shared/ui/EnumChoiceField'
import { FunctionalityCodes, hasFunctionality } from '../../shared/auth/functionalityCodes'
import { useSessionStore } from '../session/useSessionStore'
import { sortAlpha } from '../../shared/lib/alphaSort'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { LoadingState } from '../../shared/ui/LoadingState'
import { formModeTitle, StickyBack } from '../../shared/ui/StickyBack'
import { FormErrorSummary } from '../../shared/ui/FormErrorSummary'
import { FORM_FIX_MESSAGE, formError, requiredError } from '../../shared/lib/formErrors'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { useToastStore } from '../feedback/useToastStore'
import {
  ALL_SERVICES,
  ALL_SERVICES_OPTION,
  ALL_SIDES,
  ALL_SIDES_OPTION,
  allMultiDisplayValue,
  resolveAllMultiChange,
} from './nodeTypeForm'

/** The Enum Management list injects a synthetic card for this bespoke editor. */
export const UNIT_LEVEL_TYPE_KEY = 'unit-level-type'
export const UNIT_LEVEL_TYPE_LABEL = 'Unit Level Type'
const BASE = '/standard/enums/unit-level-type'

function matches(value, query) {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return String(value || '').toLowerCase().includes(needle)
}

function sideName(sides, id) {
  return sides.find((side) => String(side.id) === String(id))?.name || `#${id}`
}

function serviceName(services, id) {
  return services.find((service) => String(service.id) === String(id))?.label || `#${id}`
}

export function UnitLevelTypeListPage() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const [rows, setRows] = useState(null)
  const [sides, setSides] = useState(EMPTY_LIST)
  const [services, setServices] = useState(EMPTY_LIST)
  const [query, setQuery] = useState('')

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const [list, sideRows, serviceRows] = await Promise.all([
          get('/unit-level-types'),
          get('/sides').catch(() => EMPTY_LIST),
          listEnumChoices('force-service').catch(() => EMPTY_LIST),
        ])
        if (!live) return
        setRows(list || EMPTY_LIST)
        setSides((Array.isArray(sideRows) ? sideRows : EMPTY_LIST).filter((side) => side.kind === 'side'))
        setServices(Array.isArray(serviceRows) ? serviceRows : EMPTY_LIST)
      } catch (error) {
        if (!live) return
        setRows(EMPTY_LIST)
        push(error?.message || 'Unit level types could not be loaded.', 'error')
      }
    })()
    return () => { live = false }
  }, [push])

  const metaOf = (row) => {
    const range = row.maxLevel != null ? `Depth ${row.maxLevel}–${row.minLevel}` : `Depth 1–${row.minLevel}`
    const svc = (row.services || []).length ? sortAlpha(row.services.map((id) => serviceName(services, id)).filter(Boolean)).join(', ') : 'All services'
    const side = (row.sides || []).length ? sortAlpha(row.sides.map((id) => sideName(sides, id)).filter(Boolean)).join(', ') : 'All sides'
    return `${range} · ${svc} · ${side}`
  }

  const visible = useMemo(() => sortAlpha((rows || EMPTY_LIST).filter((row) => matches(row.name, query)), (row) => row.name), [rows, query])

  if (!rows) return <LoadingState label="Loading unit level types" />

  const openNew = () => navigate(`${BASE}/new`)

  return (
    <ExerciseLayout actions={<CreateAction label="Create Level" onClick={openNew} />}>
      <Stack spacing={1.25}>
        <StickyBack title={UNIT_LEVEL_TYPE_LABEL} onClick={() => navigate('/standard/enums')} />
        <TextField label="Find A Level" value={query} onChange={(event) => setQuery(event.target.value)} fullWidth size="small" />
        {!rows.length ? (
          <Box sx={{ py: 6, px: 3, textAlign: 'center', border: 1, borderColor: 'divider', borderStyle: 'dashed', borderRadius: 2 }}>
            <Typography variant="h6" sx={{ mb: 2 }}>No Levels Yet</Typography>
            <CreateAction label="Create Level" onClick={openNew} />
          </Box>
        ) : !visible.length ? (
          <Typography variant="body2" color="text.secondary">No levels match.</Typography>
        ) : (
          visible.map((row) => (
            <EntityCard
              key={row.id}
              title={row.name}
              meta={metaOf(row)}
              onClick={() => navigate(`${BASE}/${row.id}`)}
              actions={<IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => navigate(`${BASE}/${row.id}`)} />}
            />
          ))
        )}
      </Stack>
    </ExerciseLayout>
  )
}

export function UnitLevelTypeEditorPage() {
  const { id } = useParams()
  const isNew = !id || id === 'new'
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canAddEnum = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_ENUMS)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sides, setSides] = useState(EMPTY_LIST)
  const [services, setServices] = useState(EMPTY_LIST)
  const [name, setName] = useState('')
  const [sideIds, setSideIds] = useState([])
  const [serviceIds, setServiceIds] = useState([])
  const [minLevel, setMinLevel] = useState('')
  const [maxLevel, setMaxLevel] = useState('')
  const [errors, setErrors] = useState({})
  const [banner, setBanner] = useState('')

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const [sideRows, serviceRows] = await Promise.all([
          get('/sides').catch(() => EMPTY_LIST),
          listEnumChoices('force-service').catch(() => EMPTY_LIST),
        ])
        if (!live) return
        setSides((Array.isArray(sideRows) ? sideRows : EMPTY_LIST).filter((side) => side.kind === 'side'))
        setServices(Array.isArray(serviceRows) ? serviceRows : EMPTY_LIST)
        if (!isNew) {
          const row = await get(`/unit-level-types/${id}`)
          if (!live) return
          setName(row.name || '')
          setSideIds((row.sides || []).map(String))
          setServiceIds((row.services || []).map(String))
          setMinLevel(row.minLevel != null ? String(row.minLevel) : '')
          setMaxLevel(row.maxLevel != null ? String(row.maxLevel) : '')
        }
        if (live) setReady(true)
      } catch (error) {
        if (!live) return
        push(error?.message || 'The level could not be opened.', 'error')
        navigate(BASE, { replace: true })
      }
    })()
    return () => { live = false }
  }, [id, isNew, navigate, push])

  const back = () => navigate(BASE)

  const save = async () => {
    const next = {}
    if (!name.trim()) next.name = requiredError('Name')
    const min = Number(minLevel)
    if (minLevel === '' || !Number.isInteger(min)) next.minLevel = formError('Enter a whole-number minimum level.')
    else if (min < 0) next.minLevel = formError('Minimum level cannot be negative.')
    let max = null
    if (maxLevel !== '') {
      max = Number(maxLevel)
      if (!Number.isInteger(max)) next.maxLevel = formError('Maximum level must be a whole number.')
      else if (max < 0) next.maxLevel = formError('Maximum level cannot be negative.')
      else if (Number.isInteger(min) && max > min) next.maxLevel = formError('Maximum level must be at most the minimum level.')
    }
    setErrors(next)
    if (Object.keys(next).length) {
      setBanner(FORM_FIX_MESSAGE)
      return
    }
    setBusy(true)
    setBanner('')
    const body = {
      name: name.trim(),
      sides: sideIds.map(Number).filter((value) => Number.isFinite(value)),
      services: serviceIds.map(Number).filter((value) => Number.isFinite(value)),
      minLevel: min,
      maxLevel: max,
    }
    try {
      if (isNew) {
        await post('/unit-level-types', body)
        push('Level created.', 'success')
      } else {
        await put(`/unit-level-types/${id}`, body)
        push('Level saved.', 'success')
      }
      navigate(BASE, { replace: true })
    } catch (error) {
      const fieldErrors = error?.fieldErrors || {}
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors)
      setBanner(error?.message || 'The level could not be saved.')
      push(error?.message || 'The level could not be saved.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await del(`/unit-level-types/${id}`)
      push('Level removed.', 'success')
      navigate(BASE)
    } catch (error) {
      push(error?.message || 'The level could not be removed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!ready) return <LoadingState label="Opening level" />

  return (
    <ExerciseLayout>
      <Stack spacing={2} sx={{ width: '100%', maxWidth: 'none' }}>
        <StickyBack title={formModeTitle(UNIT_LEVEL_TYPE_LABEL, isNew)} onClick={back} disabled={busy} />
        <FormErrorSummary errors={errors} message={banner} />
        <TextField
          label="Name"
          required
          size="small"
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={Boolean(errors.name)}
          helperText={errors.name || ' '}
          slotProps={{ htmlInput: { maxLength: 120 } }}
        />
        <SearchSelect
          multiple
          size="small"
          label="Sides"
          options={[ALL_SIDES_OPTION, ...sides]}
          value={allMultiDisplayValue(sideIds, ALL_SIDES)}
          onChange={(ids) => setSideIds(resolveAllMultiChange(sideIds, ids, ALL_SIDES))}
          getOptionLabel={(side) => side.name}
          getOptionValue={(side) => String(side.id)}
          helperText="Empty = All Sides"
          noOptionsText="No sides"
        />
        <EnumChoiceField
          listKey="force-service"
          multiple
          size="small"
          label="Services"
          options={[ALL_SERVICES_OPTION, ...services]}
          value={allMultiDisplayValue(serviceIds, ALL_SERVICES)}
          onChange={(ids) => setServiceIds(resolveAllMultiChange(serviceIds, ids, ALL_SERVICES))}
          getOptionLabel={(service) => service.label}
          getOptionValue={(service) => String(service.id ?? service.code)}
          helperText="Empty = All Services"
          noOptionsText="No Force services"
          canAdd={canAddEnum}
          onAdded={(created) => setServices((current) => (
            current.some((row) => String(row.id) === String(created.id)) ? current : sortEnumChoices([...current, created])
          ))}
        />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} useFlexGap>
          <Box sx={{ flex: 1, minWidth: 0, width: '100%' }}>
            <TextField
              label="Min (Deepest Depth)"
              required
              type="number"
              size="small"
              fullWidth
              value={minLevel}
              onChange={(event) => setMinLevel(event.target.value)}
              error={Boolean(errors.minLevel)}
              helperText={errors.minLevel || ' '}
              inputProps={{ step: 1 }}
            />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0, width: '100%' }}>
            <TextField
              label="Max (Shallowest Depth, Optional)"
              type="number"
              size="small"
              fullWidth
              value={maxLevel}
              onChange={(event) => setMaxLevel(event.target.value)}
              error={Boolean(errors.maxLevel)}
              helperText={errors.maxLevel || ' '}
              inputProps={{ step: 1 }}
            />
          </Box>
        </Stack>
        <Stack direction="row" spacing={1} useFlexGap sx={{ justifyContent: 'flex-end' }}>
          {!isNew ? (
            <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} color="error" disabled={busy} onClick={remove} />
          ) : null}
          <IconAction
            label={busy ? 'Saving…' : isNew ? 'Create Level' : 'Save Level'}
            icon={<SaveOutlinedIcon fontSize="small" />}
            variant="contained"
            disabled={busy}
            onClick={save}
          />
        </Stack>
      </Stack>
    </ExerciseLayout>
  )
}
