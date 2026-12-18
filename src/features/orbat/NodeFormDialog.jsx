import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Tab,
  Tabs,
  TextField,
} from '@mui/material'
import CheckIcon from '@mui/icons-material/Check'
import CloseIcon from '@mui/icons-material/Close'
import { IconField } from '../../shared/ui/IconPicker'
import { IconAction } from '../../shared/ui/IconAction'
import { EnumChoiceField } from '../../shared/ui/EnumChoiceField'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { SideIconColorField, SIDE_ICON_COLOR_FALLBACK } from '../../shared/ui/SideIconColorField'
import { LocationFields } from '../../shared/map/LocationFields'
import { roundCoordinate, useLocationPick } from '../../shared/map/useLocationPick'
import { sortAlpha } from '../../shared/lib/alphaSort'
import { titleCase } from '../../shared/lib/titleCase'
import { FormErrorSummary } from '../../shared/ui/FormErrorSummary'
import { FORM_FIX_MESSAGE, requiredError } from '../../shared/lib/formErrors'
import { allowedChildren, fieldsOf, parentsForType, placementReason } from './nodeRules'
import { submarinePotentialOf, surfacePotentialOf } from '../naval/navalModel'

const ROLLUP_KEYS = new Set(['rollup_a_vehicles', 'rollup_b_vehicles', 'rollup_other_vehicles'])
const LOCATION_KEYS = new Set(['latitude', 'longitude', 'location_name'])

/** ORBAT node attribute labels shown in create/edit forms. */
function fieldLabel(field) {
  if (!field) return ''
  if (field.key === 'code' || String(field.label || '').trim().toLowerCase() === 'code') return 'Alias'
  if (field.key === 'location_name') return 'Location Name'
  if (field.key === 'rollup_other_vehicles') return 'Other Vehicles'
  return titleCase(field.label || field.key)
}

function emptyValues(type, preset) {
  const values = { name: preset?.name || '', nodeTypeId: type?.id ?? preset?.nodeTypeId ?? '' }
  fieldsOf(type).forEach((field) => {
    values[field.key] = preset?.[field.key] ?? ''
  })
  return values
}

function renderAttributeField({
  field,
  values,
  setField,
  landUnitTypeOptions,
  canAddEnum,
  sideId,
  onLandUnitTypeAdded,
  surfaceClasses,
  submarineClasses,
  navalPotential,
}) {
  if (field.key === 'land_unit_type') {
    return (
      <EnumChoiceField
        key={field.key}
        listKey="land-unit-type"
        required={field.required}
        label={fieldLabel(field)}
        options={landUnitTypeOptions}
        value={values[field.key] ?? ''}
        onChange={(id) => setField(field.key, id === '' || id == null ? '' : String(id))}
        canAdd={canAddEnum}
        sideId={sideId}
        onAdded={onLandUnitTypeAdded}
      />
    )
  }
  if (field.key === 'vessel_class' && surfaceClasses.length) {
    return (
      <SearchSelect
        key={field.key}
        required={field.required}
        size="small"
        label={fieldLabel(field)}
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
        label={fieldLabel(field)}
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
        label={fieldLabel(field)}
        clearLabel={field.required ? undefined : 'None'}
        options={(field.options || []).map((option) => ({ id: option, name: String(option).replaceAll('_', ' ') }))}
        value={values[field.key] ?? ''}
        onChange={(id) => setField(field.key, id)}
        getOptionLabel={(option) => option.name}
        getOptionValue={(option) => option.id}
      />
    )
  }
  const autoPotential = field.key === 'potential' && navalPotential != null
  const rollupOnly = ROLLUP_KEYS.has(field.key)
  const derived = autoPotential || rollupOnly
  let displayValue = values[field.key] ?? ''
  if (field.key === 'potential' && navalPotential != null) displayValue = navalPotential
  if (rollupOnly && displayValue === '') displayValue = 0
  return (
    <TextField
      key={field.key}
      required={derived ? false : field.required}
      size="small"
      type={field.type === 'number' ? 'number' : 'text'}
      label={fieldLabel(field)}
      value={displayValue}
      slotProps={{
        ...(derived ? { input: { readOnly: true } } : {}),
        htmlInput: {
          ...(field.type === 'number' ? { step: 'any' } : {}),
          required: false,
        },
      }}
      onChange={derived ? undefined : (event) => setField(field.key, event.target.value)}
    />
  )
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
  arsenalBook,
  navalBook,
  landUnitTypeOptions = [],
  canAddEnum = false,
  sideId = null,
  homeSideId = null,
  nodes = [],
  levels = [],
  chooseParent = false,
  suggestedParentId = null,
  side = null,
  themes = [],
  onLandUnitTypeAdded,
  onClose,
  onSubmit,
}) {
  const scopeSideId = homeSideId ?? parent?.homeSideId ?? sideId
  const choices = useMemo(() => {
    if (initial) return types.filter((type) => String(type.id) === String(initial.nodeTypeId))
    if (chooseParent && presetTypeId) return types.filter((type) => String(type.id) === String(presetTypeId))
    return allowedChildren(types, parent, nodes, scopeSideId, levels)
  }, [types, parent, nodes, initial, chooseParent, presetTypeId, scopeSideId, levels])
  const [typeId, setTypeId] = useState('')
  const [parentChoice, setParentChoice] = useState('')
  const [iconPath, setIconPath] = useState('')
  const [sideColour, setSideColour] = useState(SIDE_ICON_COLOR_FALLBACK)
  const [sideIcon, setSideIcon] = useState('')
  const [sideThemeId, setSideThemeId] = useState('')
  const [values, setValues] = useState({ name: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState(0)
  const type = types.find((item) => String(item.id) === String(typeId)) || null
  const editSide = Boolean(side)

  const wasOpen = useRef(false)
  useEffect(() => {
    const opening = open && !wasOpen.current
    wasOpen.current = open
    if (!opening) return
    const startId = initial?.nodeTypeId || presetTypeId || choices[0]?.id || ''
    const start = types.find((item) => String(item.id) === String(startId))
    setTypeId(startId === '' ? '' : String(startId))
    setIconPath(initial?.iconPath || start?.iconPath || '')
    setSideColour(side?.colour || SIDE_ICON_COLOR_FALLBACK)
    setSideIcon(side?.icon || '')
    setSideThemeId(side?.themeId == null ? '' : String(side.themeId))
    const next = emptyValues(start, initial || preset)
    if (chooseParent && start) {
      const options = parentsForType(start, nodes, types, scopeSideId, levels)
      const suggested = options.some((node) => node.id === suggestedParentId)
        ? suggestedParentId
        : (options.length === 1 ? options[0].id : '')
      setParentChoice(suggested || '')
    } else {
      setParentChoice('')
    }
    setValues(next)
    setError('')
    setTab(0)
  }, [open, initial, preset, presetTypeId, parent, choices, types, chooseParent, nodes, suggestedParentId, side, scopeSideId, levels])

  const setField = (key, value) => setValues((current) => ({ ...current, [key]: value }))
  const picking = useLocationPick((state) => state.armed)
  const parentOptions = useMemo(
    () => (chooseParent ? sortAlpha(parentsForType(type, nodes, types, scopeSideId, levels), (node) => node.name) : []),
    [chooseParent, type, nodes, types, scopeSideId, levels],
  )
  const sideThemeOptions = useMemo(() => {
    if (!side) return []
    return (themes || []).filter((theme) => (
      theme.holderKind === 'FREE'
      || (theme.holderKind === 'SIDE' && String(theme.holderId) === String(side.id))
    ))
  }, [side, themes])
  const pickParent = (id) => {
    setParentChoice(id)
  }

  const submit = async () => {
    const missing = []
    if (chooseParent && !parentChoice) missing.push(requiredError('Parent'))
    if (!type) missing.push(choices.length ? requiredError('Node Type') : 'Nothing With A Matching Level, Side, And Force Service Can Sit Here.')
    if (type && !initial) {
      const parentNode = chooseParent
        ? nodes.find((node) => String(node.id) === String(parentChoice))
        : parent
      const reason = placementReason(type, parentNode, nodes, scopeSideId, levels, types)
      if (reason) missing.push(titleCase(reason))
    }
    if (!String(values.name || '').trim()) missing.push(requiredError('Name'))
    if (editSide && !sideThemeId) missing.push(requiredError('Theme'))
    if (type) {
      fieldsOf(type).forEach((field) => {
        if (!field.required) return
        if (ROLLUP_KEYS.has(field.key)) return
        if (field.key === 'potential' && (type.code === 'NAVAL_SURFACE' || type.code === 'NAVAL_SUBMARINE')) return
        const raw = values[field.key]
        if (raw === '' || raw == null) missing.push(requiredError(fieldLabel(field)))
      })
    }
    if (missing.length) {
      setError(missing.join(' '))
      setTab(0)
      return
    }
    const node = { ...values, name: String(values.name).trim(), nodeTypeId: type.id, iconPath: iconPath || null }
    fieldsOf(type).forEach((field) => {
      const raw = node[field.key]
      if (field.key === 'latitude' || field.key === 'longitude') {
        node[field.key] = raw === '' || raw == null ? null : roundCoordinate(raw)
      } else if (field.type === 'number') node[field.key] = raw === '' || raw == null ? null : Number(raw)
      else if (raw === '') node[field.key] = null
    })
    if (type.code === 'NAVAL_SURFACE') node.potential = surfacePotentialOf(node, navalBook, arsenalBook)
    if (type.code === 'NAVAL_SUBMARINE') node.potential = submarinePotentialOf(node, navalBook, arsenalBook)
    const sidePatch = editSide
      ? { colour: sideColour, icon: sideIcon || null, themeId: sideThemeId }
      : undefined
    setBusy(true)
    setError('')
    try {
      await onSubmit(node, chooseParent ? parentChoice : undefined, sidePatch)
    } catch (failure) {
      setError(failure?.message || 'The node could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  const catalogue = fieldsOf(type)
  const generalFields = catalogue.filter((field) => field.required && !LOCATION_KEYS.has(field.key))
  const advancedFields = catalogue.filter((field) => !field.required && !LOCATION_KEYS.has(field.key))
  const latitude = catalogue.find((field) => field.key === 'latitude')
  const longitude = catalogue.find((field) => field.key === 'longitude')
  const locationField = catalogue.find((field) => field.key === 'location_name')
  const locationRequired = Boolean(locationField?.required || latitude?.required || longitude?.required)
  const locationInGeneral = locationRequired
  const locationInAdvanced = Boolean(locationField || latitude || longitude) && !locationRequired
  const navalPotential = type?.code === 'NAVAL_SURFACE'
    ? surfacePotentialOf(values, navalBook, arsenalBook)
    : type?.code === 'NAVAL_SUBMARINE'
      ? submarinePotentialOf(values, navalBook, arsenalBook)
      : null
  const surfaceClasses = (navalBook?.surfaceClasses || []).map((row) => ({ code: row.id, label: row.name }))
  const submarineClasses = (navalBook?.submarineClasses || []).map((row) => ({ code: row.id, label: row.name }))
  const fieldProps = {
    values,
    setField,
    landUnitTypeOptions,
    canAddEnum,
    sideId,
    onLandUnitTypeAdded,
    surfaceClasses,
    submarineClasses,
    navalPotential,
  }
  const showAdvanced = advancedFields.length > 0 || locationInAdvanced

  const locationBlock = (required) => (
    <>
      {locationField ? (
        <TextField
          required={required && Boolean(locationField.required)}
          size="small"
          label={fieldLabel(locationField)}
          value={values.location_name ?? ''}
          slotProps={{ htmlInput: { required: false } }}
          onChange={(event) => setField('location_name', event.target.value)}
        />
      ) : null}
      {latitude || longitude ? (
        <LocationFields
          required={required && Boolean(latitude?.required || longitude?.required)}
          latitude={latitude ? values.latitude ?? '' : undefined}
          longitude={longitude ? values.longitude ?? '' : undefined}
          onLatitude={(value) => setField('latitude', value)}
          onLongitude={(value) => setField('longitude', value)}
        />
      ) : null}
    </>
  )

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
      noValidate
      onSubmit={(event) => { event.preventDefault(); submit() }}
      sx={picking ? { pointerEvents: 'none' } : undefined}
      slotProps={{ paper: { sx: picking ? { visibility: 'hidden' } : undefined } }}
    >
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        {showAdvanced ? (
          <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ mb: 1, minHeight: 36 }}>
            <Tab label="General" sx={{ minHeight: 36 }} />
            <Tab label="Advanced" sx={{ minHeight: 36 }} />
          </Tabs>
        ) : null}
        <Stack spacing={1.25} sx={{ pt: showAdvanced ? 0 : 1 }}>
          {tab === 0 || !showAdvanced ? (
            <>
              {choices.length || chooseParent ? null : (
                <TextField
                  error
                  size="small"
                  value="Nothing with a matching Level, side, and Force service can sit here."
                  slotProps={{ input: { readOnly: true } }}
                />
              )}
              {chooseParent ? (
                <FormControl size="small" required fullWidth>
                  <InputLabel id="orbat-parent-label">Orbatted To</InputLabel>
                  <Select
                    labelId="orbat-parent-label"
                    label="Orbatted To"
                    value={parentOptions.some((node) => node.id === parentChoice) ? parentChoice : ''}
                    onChange={(event) => pickParent(event.target.value)}
                    MenuProps={{
                      sx: { zIndex: (muiTheme) => muiTheme.zIndex.modal + 2 },
                      slotProps: { paper: { sx: { maxHeight: 280 } } },
                    }}
                  >
                    {parentOptions.map((node) => {
                      const named = types.find((item) => String(item.id) === String(node.nodeTypeId))
                      const label = named?.name ? `${node.name} · ${named.name}` : node.name
                      return <MenuItem key={node.id} value={node.id}>{label}</MenuItem>
                    })}
                  </Select>
                </FormControl>
              ) : null}
              <SearchSelect
                required
                size="small"
                label="Node Type"
                options={choices}
                value={choices.some((item) => String(item.id) === String(typeId)) ? typeId : ''}
                disabled={Boolean(initial?.nodeTypeId) || chooseParent || !choices.length}
                onChange={(id) => {
                  const next = types.find((item) => String(item.id) === String(id))
                  setTypeId(id)
                  setIconPath(next?.iconPath || '')
                  setValues(emptyValues(next, { ...values, nodeTypeId: next?.id }))
                }}
                getOptionLabel={(item) => item.name}
                getOptionValue={(item) => String(item.id)}
              />
              <IconField label="Symbol" value={iconPath} onChange={setIconPath} theme={iconTheme} />
              <TextField required size="small" label="Name" value={values.name || ''} onChange={(event) => setField('name', event.target.value)} slotProps={{ htmlInput: { required: false } }} />
              {editSide ? (
                <>
                  <SideIconColorField size="small" colour={sideColour} onChange={setSideColour} />
                  <IconField label="Side symbol" value={sideIcon} onChange={setSideIcon} />
                  <SearchSelect
                    size="small"
                    required
                    label="Theme"
                    options={sideThemeOptions}
                    value={sideThemeId}
                    onChange={setSideThemeId}
                    getOptionLabel={(theme) => theme.name}
                    getOptionValue={(theme) => String(theme.id)}
                  />
                </>
              ) : null}
              {locationInGeneral ? locationBlock(true) : null}
              {generalFields.map((field) => renderAttributeField({ field, ...fieldProps }))}
            </>
          ) : (
            <>
              {locationInAdvanced ? locationBlock(false) : null}
              {advancedFields.map((field) => renderAttributeField({ field, ...fieldProps }))}
              {!advancedFields.length && !locationInAdvanced ? (
                <TextField size="small" value="No additional fields." slotProps={{ input: { readOnly: true } }} />
              ) : null}
            </>
          )}
          {error ? <FormErrorSummary message={error || FORM_FIX_MESSAGE} /> : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <IconAction label="Cancel" icon={<CloseIcon fontSize="small" />} onClick={onClose} disabled={busy} />
        <IconAction type="submit" label={busy ? 'Saving' : 'Done'} icon={<CheckIcon fontSize="small" />} variant="contained" disabled={busy} />
      </DialogActions>
    </Dialog>
  )
}
