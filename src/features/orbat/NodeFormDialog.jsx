import { useEffect, useMemo, useRef, useState } from 'react'
import { Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from '@mui/material'
import CheckIcon from '@mui/icons-material/Check'
import CloseIcon from '@mui/icons-material/Close'
import { IconField } from '../../shared/ui/IconPicker'
import { IconAction } from '../../shared/ui/IconAction'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { locationStartAdornment, useSharedMapPick } from '../../shared/map/PickOnMap'
import { useLocationPick } from '../../shared/map/useLocationPick'
import { allowedChildren, fieldsOf, typeCode } from './nodeRules'
import { computeUnitPotentialBreakdown } from '../land/landPotential'
import { submarinePotentialOf, surfacePotentialOf } from '../naval/navalModel'

const ROLLUP_KEYS = new Set(['rollup_a_vehicles', 'rollup_b_vehicles'])

function emptyValues(type, preset) {
  const values = { name: preset?.name || '', nodeTypeId: type?.id ?? preset?.nodeTypeId ?? '' }
  fieldsOf(type).forEach((field) => {
    values[field.key] = preset?.[field.key] ?? ''
  })
  return values
}

/** One form for adding or editing a node. Fields come from the node type catalogue. */
export function NodeFormDialog({
  open,
  title,
  types = [],
  parent,
  initial,
  preset,
  presetTypeId,
  iconTheme,
  landBook,
  arsenalBook,
  navalBook,
  landUnitTypeOptions = [],
  onClose,
  onSubmit,
}) {
  const parentType = types.find((type) => String(type.id) === String(parent?.nodeTypeId)) || null
  const choices = useMemo(() => (initial ? types.filter((type) => String(type.id) === String(initial.nodeTypeId)) : allowedChildren(types, parentType)), [types, parentType, initial])
  const [typeId, setTypeId] = useState('')
  const [iconPath, setIconPath] = useState('')
  const [values, setValues] = useState({ name: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const type = types.find((item) => String(item.id) === String(typeId)) || null

  const wasOpen = useRef(false)
  useEffect(() => {
    const opening = open && !wasOpen.current
    wasOpen.current = open
    if (!opening) return
    const startId = initial?.nodeTypeId || presetTypeId || choices[0]?.id || ''
    const start = types.find((item) => String(item.id) === String(startId))
    setTypeId(startId === '' ? '' : String(startId))
    setIconPath(initial?.iconPath || start?.iconPath || '')
    const next = emptyValues(start, initial || preset)
    if (!initial && parent && start?.code === 'GOC') {
      next.formation_type = typeCode(parent).toLowerCase()
      next.formation_id = parent.id
    }
    setValues(next)
    setError('')
  }, [open, initial, preset, presetTypeId, parent, choices, types])

  const setField = (key, value) => setValues((current) => ({ ...current, [key]: value }))
  const picking = useLocationPick((state) => state.armed)
  const locationOwner = useSharedMapPick((point) => setValues((current) => ({
    ...current,
    latitude: point.latitude,
    longitude: point.longitude,
  })))

  const submit = async () => {
    if (!type) {
      setError('Choose a node type.')
      return
    }
    if (!String(values.name || '').trim()) {
      setError('Enter a name.')
      return
    }
    const node = { ...values, name: String(values.name).trim(), nodeTypeId: type.id, iconPath: iconPath || null }
    fieldsOf(type).forEach((field) => {
      const raw = node[field.key]
      if (field.type === 'number') node[field.key] = raw === '' || raw == null ? null : Number(raw)
      else if (raw === '') node[field.key] = null
    })
    if (type.code === 'LAND_UNIT') {
      const breakdown = computeUnitPotentialBreakdown(node, landBook, arsenalBook)
      node.potential = breakdown.total
    }
    if (type.code === 'NAVAL_SURFACE') node.potential = surfacePotentialOf(node, navalBook, arsenalBook)
    if (type.code === 'NAVAL_SUBMARINE') node.potential = submarinePotentialOf(node, navalBook, arsenalBook)
    setBusy(true)
    setError('')
    try {
      await onSubmit(node)
    } catch (failure) {
      setError(failure?.message || 'The node could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  const catalogue = fieldsOf(type)
  const latitude = catalogue.find((field) => field.key === 'latitude')
  const longitude = catalogue.find((field) => field.key === 'longitude')
  const otherFields = catalogue.filter((field) => field.key !== 'latitude' && field.key !== 'longitude')
  const landBreakdown = type?.code === 'LAND_UNIT'
    ? computeUnitPotentialBreakdown(values, landBook, arsenalBook)
    : null
  const navalPotential = type?.code === 'NAVAL_SURFACE'
    ? surfacePotentialOf(values, navalBook, arsenalBook)
    : type?.code === 'NAVAL_SUBMARINE'
      ? submarinePotentialOf(values, navalBook, arsenalBook)
      : null
  const surfaceClasses = (navalBook?.surfaceClasses || []).map((row) => ({ code: row.id, label: row.name }))
  const submarineClasses = (navalBook?.submarineClasses || []).map((row) => ({ code: row.id, label: row.name }))

  return (
    <Dialog
      open={open && !picking}
      keepMounted
      hideBackdrop={picking}
      onClose={(event, reason) => {
        if (picking && reason === 'escapeKeyDown') {
          useLocationPick.getState().disarm()
          return
        }
        if (!busy) onClose()
      }}
      fullWidth
      maxWidth="xs"
      component="form"
      onSubmit={(event) => { event.preventDefault(); submit() }}
      sx={picking ? { pointerEvents: 'none' } : undefined}
      slotProps={{ paper: { sx: picking ? { visibility: 'hidden' } : undefined } }}
    >
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Stack spacing={1.25} sx={{ pt: 1 }}>
          {choices.length ? null : <TextField error size="small" value="This node has no type yet, so nothing can be added under it. Edit it and choose a type first." slotProps={{ input: { readOnly: true } }} />}
          <SearchSelect
            required
            size="small"
            label="Node Type"
            options={choices}
            value={choices.some((item) => String(item.id) === String(typeId)) ? typeId : ''}
            disabled={Boolean(initial?.nodeTypeId) || !choices.length}
            onChange={(id) => {
              const next = types.find((item) => String(item.id) === String(id))
              setTypeId(id)
              setIconPath(next?.iconPath || '')
              setValues(emptyValues(next, { ...values, nodeTypeId: next?.id }))
            }}
            getOptionLabel={(item) => item.name}
            getOptionValue={(item) => String(item.id)}
          />
          <IconField label="Icon" value={iconPath} onChange={setIconPath} theme={iconTheme} />
          <TextField required size="small" label="Name" value={values.name || ''} onChange={(event) => setField('name', event.target.value)} />
          {latitude ? (
            <TextField
              required={latitude.required}
              size="small"
              type="number"
              label={latitude.label}
              value={values.latitude ?? ''}
              onChange={(event) => setField('latitude', event.target.value)}
              slotProps={{
                input: { startAdornment: locationStartAdornment(locationOwner) },
                htmlInput: { step: 'any' },
              }}
            />
          ) : null}
          {longitude ? (
            <TextField
              required={longitude.required}
              size="small"
              type="number"
              label={longitude.label}
              value={values.longitude ?? ''}
              onChange={(event) => setField('longitude', event.target.value)}
              slotProps={{
                input: { startAdornment: locationStartAdornment(locationOwner) },
                htmlInput: { step: 'any' },
              }}
            />
          ) : null}
          {otherFields.map((field) => {
            if (field.key === 'land_unit_type' && landUnitTypeOptions.length) {
              return (
                <SearchSelect
                  key={field.key}
                  required={field.required}
                  size="small"
                  label={field.label}
                  options={landUnitTypeOptions}
                  value={values[field.key] ?? ''}
                  onChange={(code) => setField(field.key, code)}
                  getOptionLabel={(row) => row.label || row.code}
                  getOptionValue={(row) => row.code}
                />
              )
            }
            if (field.key === 'vessel_class' && surfaceClasses.length) {
              return (
                <SearchSelect
                  key={field.key}
                  required={field.required}
                  size="small"
                  label={field.label}
                  options={surfaceClasses}
                  value={values[field.key] ?? ''}
                  onChange={(code) => setField(field.key, code)}
                  getOptionLabel={(row) => row.label || row.code}
                  getOptionValue={(row) => row.code}
                />
              )
            }
            if (field.key === 'submarine_class' && submarineClasses.length) {
              return (
                <SearchSelect
                  key={field.key}
                  required={field.required}
                  size="small"
                  label={field.label}
                  options={submarineClasses}
                  value={values[field.key] ?? ''}
                  onChange={(code) => setField(field.key, code)}
                  getOptionLabel={(row) => row.label || row.code}
                  getOptionValue={(row) => row.code}
                />
              )
            }
            if (field.type === 'choice') {
              return (
                <SearchSelect
                  key={field.key}
                  required={field.required}
                  size="small"
                  label={field.label}
                  clearLabel={field.required ? undefined : 'None'}
                  options={(field.options || []).map((option) => ({ id: option, name: String(option).replaceAll('_', ' ') }))}
                  value={values[field.key] ?? ''}
                  onChange={(id) => setField(field.key, id)}
                  getOptionLabel={(option) => option.name}
                  getOptionValue={(option) => option.id}
                />
              )
            }
            const autoPotential = field.key === 'potential' && (Boolean(landBreakdown) || navalPotential != null)
            const rollupOnly = ROLLUP_KEYS.has(field.key)
            const derived = autoPotential || rollupOnly
            let displayValue = values[field.key] ?? ''
            if (field.key === 'potential' && landBreakdown) displayValue = landBreakdown.total
            if (field.key === 'potential' && navalPotential != null) displayValue = navalPotential
            if (rollupOnly && displayValue === '') displayValue = 0
            return (
              <TextField
                key={field.key}
                required={derived ? false : field.required}
                size="small"
                type={field.type === 'number' ? 'number' : 'text'}
                label={field.label}
                value={displayValue}
                slotProps={{
                  ...(derived ? { input: { readOnly: true } } : {}),
                  ...(field.type === 'number' ? { htmlInput: { step: 'any' } } : {}),
                }}
                onChange={derived ? undefined : (event) => setField(field.key, event.target.value)}
              />
            )
          })}
          {error ? <TextField error value={error} size="small" slotProps={{ input: { readOnly: true } }} /> : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <IconAction label="Cancel" icon={<CloseIcon fontSize="small" />} onClick={onClose} disabled={busy} />
        <IconAction type="submit" label={busy ? 'Saving' : 'Done'} icon={<CheckIcon fontSize="small" />} variant="contained" disabled={busy || !typeId} />
      </DialogActions>
    </Dialog>
  )
}
