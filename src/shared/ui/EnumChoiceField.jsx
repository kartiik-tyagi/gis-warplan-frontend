import { useState } from 'react'
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from '@mui/material'
import { createEnumChoice } from '../api/enumChoices'
import { useToastStore } from '../../features/feedback/useToastStore'
import { EnumSelect } from './EnumSelect'
import { SearchSelect } from './SearchSelect'
import { SHORT_ENUM_LIMIT } from './stdForm'

/**
 * Enum dropdown that can add a value when the user has Manage enums.
 * `options` are `{ code, label }`. `onAdded` receives the created choice so the parent can refresh the list.
 */
export function EnumChoiceField({
  listKey,
  label,
  options = [],
  value,
  onChange,
  onAdded,
  required = false,
  multiple = false,
  clearLabel,
  canAdd = false,
  disabled = false,
  size = 'small',
  sideId = null,
}) {
  const push = useToastStore((state) => state.push)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const useMenu = !multiple && options.length <= SHORT_ENUM_LIMIT
  const Control = useMenu ? EnumSelect : SearchSelect

  const ask = () => {
    setName('')
    setOpen(true)
  }

  const add = async () => {
    setBusy(true)
    try {
      const created = await createEnumChoice(listKey, name, sideId)
      if (multiple) {
        const current = Array.isArray(value) ? value : []
        if (!current.some((code) => String(code) === String(created.code))) {
          onChange?.([...current, created.code])
        }
      } else {
        onChange?.(created.code)
      }
      onAdded?.(created)
      setOpen(false)
      setName('')
    } catch (error) {
      push(error?.message || 'The value could not be added.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Control
        size={size}
        label={label}
        options={options}
        value={multiple ? (Array.isArray(value) ? value : []) : (value || '')}
        onChange={onChange}
        required={required}
        disabled={disabled}
        multiple={multiple}
        clearLabel={clearLabel}
        getOptionLabel={(row) => row.label}
        getOptionValue={(row) => row.code}
        onCreate={canAdd ? ask : undefined}
        action={canAdd ? { label: 'Add…', onSelect: ask } : undefined}
      />
      <Dialog open={open} onClose={() => { if (!busy) setOpen(false) }} fullWidth maxWidth="xs">
        <DialogTitle>Add {label}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            size="small"
            margin="dense"
            label="Name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && name.trim()) {
                event.preventDefault()
                add()
              }
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy || !name.trim()} onClick={add}>{busy ? 'Adding' : 'Add'}</Button>
        </DialogActions>
      </Dialog>
    </>
  )
}
