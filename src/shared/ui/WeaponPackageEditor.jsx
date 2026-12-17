import { Box, IconButton, Stack, TextField, Typography } from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import { SearchSelect } from './SearchSelect'
import { IconAction } from './IconAction'
import { numOrEmpty } from './stdForm'
import { weaponById } from '../../features/arsenal/arsenalModel'
import { sortAlpha } from '../lib/alphaSort'

function softNonNeg(value) {
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) return 0
  return number
}

export function weaponsPotentialOf(weapons, arsenal) {
  let total = 0
  ;(weapons || []).forEach((row) => {
    const weapon = weaponById(arsenal, row.weaponId)
    if (!weapon) return
    const pot = softNonNeg(weapon.props?.potential ?? weapon.props?.oli ?? weapon.props?.wei)
    total += pot * softNonNeg(row.quantity)
  })
  return total
}

/**
 * Shared weapon + qty package editor for Land resources and Naval armed catalogues.
 */
export function WeaponPackageEditor({
  weapons = [],
  arsenalWeapons = [],
  arsenal,
  disabled = false,
  basePotential = 0,
  showLivePotential = true,
  potentialLabel = 'Potential',
  emptyHint = 'No weapons in the arsenal yet.',
  onChange,
  onWarn,
}) {
  const selected = new Set((weapons || []).map((row) => String(row.weaponId)).filter(Boolean))
  const unused = arsenalWeapons.filter((w) => !selected.has(String(w.id)))
  const live = softNonNeg(basePotential) + weaponsPotentialOf(weapons, arsenal)

  const optionsForRow = (weaponId) => arsenalWeapons.filter(
    (w) => String(w.id) === String(weaponId) || !selected.has(String(w.id)),
  )

  const setRow = (index, patch) => {
    const next = (weapons || []).map((row, i) => (i === index ? { ...row, ...patch } : row))
    if (patch.weaponId) {
      const ids = next.map((row) => String(row.weaponId)).filter(Boolean)
      if (new Set(ids).size !== ids.length) {
        onWarn?.('That weapon is already on this template. Raise Qty on the existing row.')
        return
      }
    }
    onChange?.(next)
  }

  const addRow = () => {
    if (!unused.length) {
      onWarn?.('All weapons are already on this template. Change Qty on an existing row.')
      return
    }
    onChange?.([...(weapons || []), { weaponId: sortAlpha(unused, (weapon) => weapon.name)[0].id, quantity: 1 }])
  }

  return (
    <Stack spacing={1}>
      {showLivePotential ? (
        <TextField
          size="small"
          type="number"
          label={potentialLabel}
          value={live}
          InputProps={{ readOnly: true }}
        />
      ) : null}
      <Typography variant="overline">Weapons</Typography>
      {!arsenalWeapons.length ? (
        <Typography variant="body2" color="text.secondary">{emptyHint}</Typography>
      ) : null}
      {sortAlpha((weapons || []).map((row, index) => ({ row, index })), ({ row }) => weaponById(arsenal, row.weaponId)?.name || '').map(({ row, index }) => (
        <Stack key={`${row.weaponId || 'empty'}-${index}`} direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ alignItems: 'center' }}>
          <Box sx={{ flex: 1, width: '100%' }}>
            <SearchSelect
              size="small"
              label="Weapon"
              options={optionsForRow(row.weaponId)}
              value={row.weaponId || ''}
              disabled={disabled}
              onChange={(wid) => setRow(index, { weaponId: wid })}
              getOptionLabel={(w) => w.name}
              getOptionValue={(w) => w.id}
            />
          </Box>
          <TextField
            size="small"
            type="number"
            label="Qty"
            value={numOrEmpty(row.quantity)}
            disabled={disabled}
            inputProps={{ min: 1, step: 1 }}
            onChange={(e) => setRow(index, { quantity: e.target.value })}
            sx={{ width: { sm: 96 } }}
          />
          <IconButton
            aria-label="Remove weapon"
            disabled={disabled}
            onClick={() => onChange?.((weapons || []).filter((_, i) => i !== index))}
          >
            <DeleteOutlinedIcon fontSize="small" />
          </IconButton>
        </Stack>
      ))}
      <IconAction
        label="Add weapon"
        icon={<AddIcon fontSize="small" />}
        disabled={disabled || !unused.length}
        onClick={addRow}
      />
    </Stack>
  )
}
