import { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Box,
  Chip,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import { IconAction } from '../../shared/ui/IconAction'
import {
  aircraftCapacityOf,
  allottedAircraftAtBase,
  allottedQty,
  hasAircraftCapacity,
  holdingQty,
  maxAircraftAllotment,
  remainingPool,
  setAllotment,
} from './airModel'

function QtyField({ label, helper, value, max, disabled, onCommit }) {
  const [text, setText] = useState(String(value ?? 0))
  useEffect(() => setText(String(value ?? 0)), [value])
  return (
    <TextField
      size="small"
      type="number"
      label={label}
      value={text}
      helperText={helper}
      disabled={disabled}
      inputProps={{ min: 0, max: max == null ? undefined : max, step: 1 }}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        const number = text === '' ? 0 : Number(text)
        if (number === Number(value ?? 0)) return
        onCommit(number)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
      }}
    />
  )
}

/** Dock sub-view: allot aircraft and weapons from the side pool onto one AIRBASE node. */
export function AirAllotmentPanel({ node, air, editable, onChange, onBack }) {
  const capacity = aircraftCapacityOf(node)
  const canHost = hasAircraftCapacity(node)
  const atBase = useMemo(() => allottedAircraftAtBase(air, node.id), [air, node.id])

  const aircraftRows = useMemo(() => {
    const ids = new Set([
      ...(air.aircraft || []).map((row) => String(row.id)),
      ...(air.aircraftAllotments || [])
        .filter((row) => String(row.airbaseNodeId) === String(node.id))
        .map((row) => String(row.typeId)),
    ])
    return [...ids].map((typeId) => {
      const type = (air.aircraft || []).find((row) => String(row.id) === typeId)
      const held = holdingQty(air.holdings.aircraft, typeId)
      const here = allottedQty(air.aircraftAllotments, typeId, node.id)
      return { typeId, type, held, here }
    }).filter((row) => row.held > 0 || row.here > 0)
  }, [air, node.id])

  const weaponRows = useMemo(() => {
    const ids = new Set([
      ...(air.weapons || []).map((row) => String(row.id)),
      ...(air.weaponAllotments || [])
        .filter((row) => String(row.airbaseNodeId) === String(node.id))
        .map((row) => String(row.typeId)),
    ])
    return [...ids].map((typeId) => {
      const type = (air.weapons || []).find((row) => String(row.id) === typeId)
      const held = holdingQty(air.holdings.weapons, typeId)
      const here = allottedQty(air.weaponAllotments, typeId, node.id)
      return { typeId, type, held, here }
    }).filter((row) => row.held > 0 || row.here > 0)
  }, [air, node.id])

  const setAircraft = (typeId, quantity) => {
    const max = maxAircraftAllotment(air, node, typeId)
    const qty = Math.min(Math.max(0, Number(quantity) || 0), max)
    onChange({
      ...air,
      aircraftAllotments: setAllotment(air.aircraftAllotments, node.id, typeId, qty),
    })
  }

  const setWeapon = (typeId, quantity) => {
    const owned = holdingQty(air.holdings.weapons, typeId)
    const elsewhere = allottedQty(air.weaponAllotments, typeId) - allottedQty(air.weaponAllotments, typeId, node.id)
    const max = Math.max(0, owned - elsewhere)
    const qty = Math.min(Math.max(0, Number(quantity) || 0), max)
    onChange({
      ...air,
      weaponAllotments: setAllotment(air.weaponAllotments, node.id, typeId, qty),
    })
  }

  return (
    <Stack spacing={1.25} sx={{ minHeight: 0 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <IconAction label="Back to tree" icon={<ArrowBackIcon fontSize="small" />} onClick={onBack} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="subtitle2" noWrap>Air resources</Typography>
          <Typography variant="caption" color="text.secondary" noWrap>{node.name}</Typography>
        </Box>
      </Stack>

      <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap' }}>
        <Chip size="small" label={`${atBase} aircraft here`} />
        <Chip
          size="small"
          variant="outlined"
          color={canHost ? 'default' : 'warning'}
          label={canHost ? `Capacity ${capacity}` : 'No capacity'}
        />
        {!editable ? <Chip size="small" label="Read only" /> : null}
      </Stack>

      {!canHost ? (
        <Alert severity="warning">
          This base has no aircraft capacity, so aircraft cannot be allotted here. Side holdings are unchanged — set capacity on the airbase node if it should host aircraft.
        </Alert>
      ) : atBase > capacity ? (
        <Alert severity="warning">
          Allotted aircraft ({atBase}) exceed this base capacity ({capacity}). Reduce allotments before saving.
        </Alert>
      ) : null}

      {!aircraftRows.length && !weaponRows.length ? (
        <Alert severity="info">
          Create aircraft/weapons and set side holdings under Standard Data → Air, then allot them here.
        </Alert>
      ) : null}

      {aircraftRows.length ? (
        <Box>
          <Typography variant="overline" color="text.secondary">Aircraft</Typography>
          <Stack spacing={1} sx={{ mt: 0.5 }}>
            {aircraftRows.map((row) => {
              const max = maxAircraftAllotment(air, node, row.typeId)
              const poolLeft = remainingPool(air.holdings.aircraft, air.aircraftAllotments, row.typeId)
              return (
                <QtyField
                  key={row.typeId}
                  label={row.type?.short_name || row.type?.name || 'Aircraft'}
                  helper={
                    canHost
                      ? `Side holds ${row.held}. Pool left ${poolLeft + row.here}. Max here now ${max}.`
                      : `Side holds ${row.held}. Allotment blocked — base capacity is 0.`
                  }
                  value={row.here}
                  max={max}
                  disabled={!editable || (!canHost && row.here === 0)}
                  onCommit={(qty) => setAircraft(row.typeId, qty)}
                />
              )
            })}
          </Stack>
        </Box>
      ) : null}

      {weaponRows.length ? (
        <Box>
          <Typography variant="overline" color="text.secondary">Weapons (stock)</Typography>
          <Stack spacing={1} sx={{ mt: 0.5 }}>
            {weaponRows.map((row) => {
              const elsewhere = allottedQty(air.weaponAllotments, row.typeId) - row.here
              const max = Math.max(0, row.held - elsewhere)
              const poolLeft = remainingPool(air.holdings.weapons, air.weaponAllotments, row.typeId)
              return (
                <QtyField
                  key={row.typeId}
                  label={row.type?.name || 'Weapon'}
                  helper={`Side holds ${row.held}. Available for this base now ${poolLeft + row.here}.`}
                  value={row.here}
                  max={max}
                  disabled={!editable}
                  onCommit={(qty) => setWeapon(row.typeId, qty)}
                />
              )
            })}
          </Stack>
        </Box>
      ) : null}
    </Stack>
  )
}
