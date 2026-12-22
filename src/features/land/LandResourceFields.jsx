import { useEffect, useState } from 'react'
import { Stack } from '@mui/material'
import { FormGrid } from '../../shared/ui/FormGrid'
import { FormTextField } from '../../shared/ui/FormTextField'
import { EnumSelect } from '../../shared/ui/EnumSelect'
import { WeaponPackageEditor, weaponsPotentialOf } from '../../shared/ui/WeaponPackageEditor'
import {
  DEFAULT_DISTANCE_UNIT,
  DEFAULT_SPEED_UNIT,
  DISTANCE_UNITS,
  SPEED_UNITS,
  distanceUnitOrDefault,
  formatSpeed,
  fromMetres,
  fromMps,
  roundSpeed,
  speedUnitOrDefault,
  toMetres,
  toMps,
} from '../../shared/lib/units'
import { COUNT_FIELDS, DISTANCE_FIELDS, SPEED_FIELDS, normalizeNodeResources } from './landModel'

/** At most two digits after the decimal point, matching the LRV speed field. */
const TWO_DECIMALS = /^\d*(?:\.\d{0,2})?$/

function displayTwoDecimals(value) {
  if (value === '' || value == null) return ''
  return formatSpeed(value)
}

function fromMetresTwoDecimals(metres, unit) {
  return displayTwoDecimals(fromMetres(metres, unit))
}

function DecimalField({ label, value, onChange, onCommit, disabled, error, readOnly = false }) {
  return (
    <FormTextField
      type="text"
      label={label}
      value={value}
      disabled={disabled}
      fieldError={error}
      onChange={(event) => {
        const next = event.target.value
        if (next !== '' && !TWO_DECIMALS.test(next)) return
        onChange(next)
      }}
      onBlur={onCommit}
      slotProps={{
        input: readOnly ? { readOnly: true } : undefined,
        htmlInput: { inputMode: 'decimal', autoComplete: 'off' },
      }}
      sx={{ flexShrink: 0 }}
    />
  )
}

function UnitValueField({ label, value, unit, units, onValue, onUnit, disabled, error, toBase, fromBase }) {
  const [text, setText] = useState(() => fromBase(value, unit))
  useEffect(() => {
    setText((current) => {
      const currentBase = toBase(current, unit)
      if (current === '' && (value === '' || value == null)) return current
      if (currentBase != null && value != null && Math.abs(currentBase - Number(value)) < 1e-6) return current
      return fromBase(value, unit)
    })
  }, [value, unit, toBase, fromBase])

  const commit = () => {
    if (text === '' || text === '.') {
      setText(text === '.' ? '' : text)
      if (text === '.') onValue(null)
      return
    }
    const rounded = roundSpeed(text)
    if (rounded == null) return
    setText(formatSpeed(rounded))
    onValue(toBase(rounded, unit))
  }

  return (
    <FormGrid sx={{ flexShrink: 0, '& > *': { minWidth: 0, flexShrink: 0 } }}>
      <DecimalField
        label={label}
        value={text}
        disabled={disabled}
        error={error}
        onChange={(next) => {
          setText(next)
          onValue(next === '' || next === '.' ? null : toBase(next, unit))
        }}
        onCommit={commit}
      />
      <EnumSelect
        label={`${label} Unit`}
        options={units}
        value={unit}
        disabled={disabled}
        onChange={onUnit}
      />
    </FormGrid>
  )
}

function PlainDecimalField({ label, value, onValue, disabled, error, readOnly }) {
  const [text, setText] = useState(() => displayTwoDecimals(value))
  useEffect(() => {
    setText((current) => {
      if (current === '' && (value === '' || value == null)) return current
      if (current !== '' && current !== '.' && value != null && Math.abs(Number(current) - Number(value)) < 1e-6) return current
      return displayTwoDecimals(value)
    })
  }, [value])

  return (
    <DecimalField
      label={label}
      value={text}
      disabled={disabled}
      error={error}
      readOnly={readOnly}
      onChange={(next) => {
        setText(next)
        onValue?.(next === '' || next === '.' ? null : Number(next))
      }}
      onCommit={() => {
        if (text === '' || text === '.') {
          if (text === '.') {
            setText('')
            onValue?.(null)
          }
          return
        }
        const rounded = roundSpeed(text)
        if (rounded == null) return
        setText(formatSpeed(rounded))
        onValue?.(rounded)
      }}
    />
  )
}

/** Resource values shared by Land Unit Resources and the ORBAT Resources tab. */
export function LandResourceFields({
  value,
  onChange,
  landWeapons = [],
  arsenal = { weapons: [] },
  disabled = false,
  errors = {},
}) {
  const resources = normalizeNodeResources(value)
  const set = (patch) => onChange?.({ ...resources, ...patch })
  const weaponsTotal = weaponsPotentialOf(resources.weapons, arsenal)
  const total = weaponsTotal + resources.forcePotentialExtra

  return (
    <Stack spacing={1.25} sx={{ flexShrink: 0, '& > *': { flexShrink: 0 } }}>
      {DISTANCE_FIELDS.filter((field) => field.key === 'detectionRangeM' || field.key === 'engagementRangeM').map((field) => (
        <UnitValueField
          key={field.key}
          label={field.label}
          value={resources[field.key]}
          unit={distanceUnitOrDefault(resources[field.unitKey])}
          units={DISTANCE_UNITS}
          disabled={disabled}
          error={errors[field.key]}
          toBase={toMetres}
          fromBase={fromMetresTwoDecimals}
          onValue={(next) => set({ [field.key]: next })}
          onUnit={(next) => set({ [field.unitKey]: distanceUnitOrDefault(next) })}
        />
      ))}
      {SPEED_FIELDS.map((field) => (
        <UnitValueField
          key={field.key}
          label={field.label}
          value={resources[field.key]}
          unit={speedUnitOrDefault(resources[field.unitKey] || DEFAULT_SPEED_UNIT)}
          units={SPEED_UNITS}
          disabled={disabled}
          error={errors[field.key]}
          toBase={toMps}
          fromBase={fromMps}
          onValue={(next) => set({ [field.key]: next })}
          onUnit={(next) => set({ [field.unitKey]: speedUnitOrDefault(next) })}
        />
      ))}
      {DISTANCE_FIELDS.filter((field) => field.key === 'frontageM' || field.key === 'depthM').map((field) => (
        <UnitValueField
          key={field.key}
          label={field.label}
          value={resources[field.key]}
          unit={distanceUnitOrDefault(resources[field.unitKey] || DEFAULT_DISTANCE_UNIT)}
          units={DISTANCE_UNITS}
          disabled={disabled}
          error={errors[field.key]}
          toBase={toMetres}
          fromBase={fromMetresTwoDecimals}
          onValue={(next) => set({ [field.key]: next })}
          onUnit={(next) => set({ [field.unitKey]: distanceUnitOrDefault(next) })}
        />
      ))}
      <FormGrid sx={{ flexShrink: 0, '& > *': { minWidth: 0, flexShrink: 0 } }}>
        {COUNT_FIELDS.map((field) => (
          <PlainDecimalField
            key={field.key}
            label={field.label}
            value={resources[field.key]}
            disabled={disabled}
            error={errors[field.key]}
            onValue={(next) => set({ [field.key]: next })}
          />
        ))}
      </FormGrid>
      <PlainDecimalField
        label="Additional Force Potential"
        value={resources.forcePotentialExtra}
        disabled={disabled}
        error={errors.forcePotentialExtra}
        onValue={(next) => set({ forcePotentialExtra: next })}
      />
      <PlainDecimalField
        label="Force Potential"
        value={Number.isFinite(total) ? total : 0}
        disabled
        readOnly
      />
      <WeaponPackageEditor
        weapons={resources.weapons}
        arsenalWeapons={landWeapons}
        arsenal={arsenal}
        disabled={disabled}
        showLivePotential={false}
        emptyHint="No LAND weapons yet."
        onChange={(next) => set({ weapons: next })}
      />
    </Stack>
  )
}
