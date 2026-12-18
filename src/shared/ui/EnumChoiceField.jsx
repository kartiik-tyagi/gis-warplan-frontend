import { useEffect, useState } from 'react'
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material'
import { createEnumChoice, getEnumListMeta } from '../api/enumChoices'
import { get } from '../api/http'
import { sortAlpha } from '../lib/alphaSort'
import { EMPTY_LIST } from '../lib/empty'
import { useToastStore } from '../../features/feedback/useToastStore'
import { EnumSelect } from './EnumSelect'
import { EnumValueFields } from './EnumValueFields'
import { SearchSelect } from './SearchSelect'
import { initialAttrs, needsRoles, validateEnumWrite } from './enumForm'
import { SHORT_ENUM_LIMIT } from './stdForm'
import { LoadingState } from './LoadingState'

/**
 * Enum dropdown that can add a value when the user has Manage enums.
 * "Add…" opens a form driven by the list meta (side + attributes), not label-only.
 * `options` are `{ id, label }`. `onAdded` receives the created choice.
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
  error = false,
  helperText,
  noOptionsText,
  getOptionLabel = (row) => row.label,
  getOptionValue = (row) => row.id,
}) {
  const push = useToastStore((state) => state.push)
  const [open, setOpen] = useState(false)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [meta, setMeta] = useState(null)
  const [sides, setSides] = useState(EMPTY_LIST)
  const [roles, setRoles] = useState(EMPTY_LIST)
  const [draftLabel, setDraftLabel] = useState('')
  const [draftSideId, setDraftSideId] = useState(sideId ? String(sideId) : '')
  const [attrs, setAttrs] = useState({})
  const [errors, setErrors] = useState({})
  const [banner, setBanner] = useState('')
  const useMenu = !multiple && options.length <= SHORT_ENUM_LIMIT
  const Control = useMenu ? EnumSelect : SearchSelect
  const sideLocked = Boolean(sideId)

  useEffect(() => {
    if (!open) return undefined
    let live = true
    setReady(false)
    setBanner('')
    setErrors({})
    setDraftLabel('')
    setDraftSideId(sideId ? String(sideId) : '')
    ;(async () => {
      try {
        const found = await getEnumListMeta(listKey)
        if (!live) return
        setMeta(found)
        let countrySides = EMPTY_LIST
        if (found.sideSpecific) {
          const allSides = (await get('/sides')) || EMPTY_LIST
          if (!live) return
          countrySides = sortAlpha(allSides.filter((side) => side.kind === 'side'), (side) => side.name)
          setSides(countrySides)
          if (!sideId && countrySides.length === 1) {
            setDraftSideId(String(countrySides[0].id))
          }
        } else {
          setSides(EMPTY_LIST)
        }
        let roleRows = EMPTY_LIST
        if (needsRoles(found.attributes)) {
          roleRows = (await get('/roles')) || EMPTY_LIST
          if (!live) return
          setRoles(roleRows)
        } else {
          setRoles(EMPTY_LIST)
        }
        setAttrs(initialAttrs(found.attributes, { roles: roleRows }))
        if (live) setReady(true)
      } catch (error) {
        if (!live) return
        setBanner(error?.message || 'The form could not be opened.')
        setReady(true)
        setMeta(null)
      }
    })()
    return () => {
      live = false
    }
  }, [open, listKey, sideId])

  const ask = () => setOpen(true)

  const close = () => {
    if (busy) return
    setOpen(false)
  }

  const add = async () => {
    if (!meta) return
    const { errors: next, body } = validateEnumWrite({
      label: draftLabel,
      active: true,
      sideId: draftSideId,
      attrs,
      sideSpecific: meta.sideSpecific,
      attributes: meta.attributes || EMPTY_LIST,
    })
    setErrors(next)
    if (Object.keys(next).length) {
      setBanner('Fix The Highlighted Fields Before Adding.')
      return
    }
    setBusy(true)
    setBanner('')
    try {
      const created = await createEnumChoice(listKey, body)
      if (multiple) {
        const current = Array.isArray(value) ? value : []
        if (!current.some((id) => String(id) === String(created.id))) {
          onChange?.([...current, created.id])
        }
      } else {
        onChange?.(created.id)
      }
      onAdded?.(created)
      setOpen(false)
    } catch (error) {
      const fieldErrors = error?.fieldErrors || {}
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors)
      const message = error?.message || 'The value could not be added.'
      setBanner(message)
      push(message, 'error')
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
        getOptionLabel={getOptionLabel}
        getOptionValue={getOptionValue}
        error={error}
        helperText={helperText}
        noOptionsText={noOptionsText}
        onCreate={canAdd ? ask : undefined}
        action={canAdd ? { label: 'Create…', onSelect: ask } : undefined}
      />
      <Dialog open={open} onClose={close} fullWidth maxWidth="sm">
        <DialogTitle>Create {label}</DialogTitle>
        <DialogContent>
          {!ready ? <LoadingState label="Loading fields" /> : null}
          {ready && banner && !meta ? <Alert severity="error">{banner}</Alert> : null}
          {ready && meta ? (
            <>
              {banner ? <Alert severity="error" sx={{ mb: 1 }}>{banner}</Alert> : null}
              <EnumValueFields
                dense
                meta={meta}
                label={draftLabel}
                onLabelChange={setDraftLabel}
                sideId={draftSideId}
                onSideChange={setDraftSideId}
                sides={sides}
                sideLocked={sideLocked}
                attrs={attrs}
                onAttrChange={(key, value) => setAttrs((current) => ({ ...current, [key]: value }))}
                roles={roles}
                errors={errors}
                disabled={busy}
              />
            </>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={close}>Cancel</Button>
          <Button
            variant="contained"
            disabled={busy || !ready || !meta}
            onClick={add}
          >
            {busy ? 'Adding' : 'Add'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}
