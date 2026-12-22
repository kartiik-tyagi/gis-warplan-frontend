import { useEffect, useState } from 'react'
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from '@mui/material'
import { get, post } from '../api/http'
import { listEnumChoices } from '../api/enumChoices'
import { sortAlpha } from '../lib/alphaSort'
import { EMPTY_LIST } from '../lib/empty'
import { useToastStore } from '../../features/feedback/useToastStore'
import {
  ALL_SERVICES,
  ALL_SERVICES_OPTION,
  ALL_SIDES,
  ALL_SIDES_OPTION,
  allMultiDisplayValue,
  resolveAllMultiChange,
} from '../../features/admin/nodeTypeForm'
import { EnumChoiceField } from './EnumChoiceField'
import { SearchSelect } from './SearchSelect'
import { LoadingState } from './LoadingState'

function validateLevel({ name, minLevel, maxLevel }) {
  const errors = {}
  if (!String(name || '').trim()) errors.name = 'Enter a name.'
  const min = Number(minLevel)
  if (minLevel === '' || !Number.isInteger(min)) errors.minLevel = 'Enter a whole-number minimum level.'
  else if (min < 0) errors.minLevel = 'Minimum level cannot be negative.'
  let max = null
  if (maxLevel !== '') {
    max = Number(maxLevel)
    if (!Number.isInteger(max)) errors.maxLevel = 'Maximum level must be a whole number.'
    else if (max < 0) errors.maxLevel = 'Maximum level cannot be negative.'
    else if (Number.isInteger(min) && max > min) errors.maxLevel = 'Maximum level must be at most the minimum level.'
  }
  return {
    errors,
    body: Object.keys(errors).length ? null : {
      name: String(name).trim(),
      minLevel: min,
      maxLevel: max,
    },
  }
}

/**
 * Text shown at the right of each Level option.
 * Uses the minimum level number.
 */
function levelOptionNumber(row) {
  if (row?.minLevel == null || row.minLevel === '') return ''
  return String(row.minLevel)

  // Alternative: the depth range shown on the Unit Level Type list.
  // To use it, comment out the return above and uncomment the lines below.
  // return row.maxLevel != null
  //   ? `Depth ${row.maxLevel}–${row.minLevel}`
  //   : `Depth 1–${row.minLevel}`
}

/**
 * Unit Level Type dropdown. Create appears when the user has Manage enums.
 * The create form matches the Unit Level Type editor: name, sides, services, min, max.
 */
export function UnitLevelChoiceField({
  label = 'Level',
  options = [],
  value,
  onChange,
  onAdded,
  canAdd = false,
  disabled = false,
  size = 'small',
  error = false,
  helperText,
  noOptionsText,
  required = false,
  defaultSideIds = EMPTY_LIST,
  defaultServiceIds = EMPTY_LIST,
}) {
  const push = useToastStore((state) => state.push)
  const [open, setOpen] = useState(false)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sides, setSides] = useState(EMPTY_LIST)
  const [services, setServices] = useState(EMPTY_LIST)
  const [name, setName] = useState('')
  const [sideIds, setSideIds] = useState(EMPTY_LIST)
  const [serviceIds, setServiceIds] = useState(EMPTY_LIST)
  const [minLevel, setMinLevel] = useState('')
  const [maxLevel, setMaxLevel] = useState('')
  const [errors, setErrors] = useState({})
  const [banner, setBanner] = useState('')
  // Level is a required choice and must stay searchable, including short lists.

  useEffect(() => {
    if (!open) return undefined
    let live = true
    setReady(false)
    setBanner('')
    setErrors({})
    setName('')
    setMinLevel('')
    setMaxLevel('')
    setSideIds((defaultSideIds || []).map(String))
    setServiceIds((defaultServiceIds || []).map(String))
    ;(async () => {
      try {
        const [sideRows, serviceRows] = await Promise.all([
          get('/sides').catch(() => EMPTY_LIST),
          listEnumChoices('force-service').catch(() => EMPTY_LIST),
        ])
        if (!live) return
        setSides(sortAlpha((Array.isArray(sideRows) ? sideRows : EMPTY_LIST).filter((side) => side.kind === 'side'), (side) => side.name))
        setServices(Array.isArray(serviceRows) ? serviceRows : EMPTY_LIST)
        setReady(true)
      } catch (err) {
        if (!live) return
        setBanner(err?.message || 'The form could not be opened.')
        setReady(true)
      }
    })()
    return () => {
      live = false
    }
  }, [open, defaultSideIds, defaultServiceIds])

  const ask = () => setOpen(true)

  const close = () => {
    if (busy) return
    setOpen(false)
  }

  const add = async () => {
    const { errors: next, body } = validateLevel({ name, minLevel, maxLevel })
    setErrors(next)
    if (!body) {
      setBanner('Fix the highlighted fields before adding.')
      return
    }
    setBusy(true)
    setBanner('')
    try {
      const created = await post('/unit-level-types', {
        ...body,
        sides: sideIds.map(Number).filter((item) => Number.isFinite(item)),
        services: serviceIds.map(Number).filter((item) => Number.isFinite(item)),
      })
      onChange?.(created.id == null ? '' : String(created.id))
      onAdded?.(created)
      setOpen(false)
    } catch (err) {
      const fieldErrors = err?.fieldErrors || {}
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors)
      const message = err?.message || 'The level could not be added.'
      setBanner(message)
      push(message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <SearchSelect
        size={size}
        label={label}
        options={options}
        value={value || ''}
        onChange={onChange}
        required={required}
        disabled={disabled}
        error={error}
        helperText={helperText}
        noOptionsText={noOptionsText}
        getOptionLabel={(row) => row.name || row.label}
        getOptionValue={(row) => String(row.id)}
        getOptionTrailing={levelOptionNumber}
        action={canAdd ? { label: 'Create…', onSelect: ask } : undefined}
      />
      <Dialog open={open} onClose={close} fullWidth maxWidth="sm">
        <DialogTitle>Create {label}</DialogTitle>
        <DialogContent>
          {!ready ? <LoadingState label="Loading fields" /> : null}
          {ready ? (
            <Stack spacing={1.25} sx={{ pt: 0.5 }}>
              {banner ? <Alert severity="error">{banner}</Alert> : null}
              <TextField
                autoFocus
                label="Name"
                required
                size="small"
                value={name}
                onChange={(event) => setName(event.target.value)}
                error={Boolean(errors.name)}
                helperText={errors.name || ' '}
                disabled={busy}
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
                helperText="Empty = all sides"
                noOptionsText="No sides"
                disabled={busy}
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
                helperText="Empty = all services"
                noOptionsText="No Force services"
                disabled={busy}
                canAdd={canAdd}
                onAdded={(created) => setServices((current) => (
                  current.some((row) => String(row.id) === String(created.id)) ? current : [...current, created]
                ))}
              />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} useFlexGap>
                <TextField
                  label="Min (deepest depth)"
                  required
                  type="number"
                  size="small"
                  fullWidth
                  value={minLevel}
                  onChange={(event) => setMinLevel(event.target.value)}
                  error={Boolean(errors.minLevel)}
                  helperText={errors.minLevel || ' '}
                  disabled={busy}
                  inputProps={{ step: 1 }}
                />
                <TextField
                  label="Max (shallowest depth, optional)"
                  type="number"
                  size="small"
                  fullWidth
                  value={maxLevel}
                  onChange={(event) => setMaxLevel(event.target.value)}
                  error={Boolean(errors.maxLevel)}
                  helperText={errors.maxLevel || ' '}
                  disabled={busy}
                  inputProps={{ step: 1 }}
                />
              </Stack>
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={close}>Cancel</Button>
          <Button variant="contained" disabled={busy || !ready} onClick={add}>
            {busy ? 'Adding' : 'Add'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}
