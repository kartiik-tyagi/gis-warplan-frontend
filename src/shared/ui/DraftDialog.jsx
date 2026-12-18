import { useEffect, useState } from 'react'
import { Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import { SearchSelect } from './SearchSelect'
import { IconAction } from './IconAction'
import { FormErrorSummary } from './FormErrorSummary'
import { FormTextField } from './FormTextField'
import { FORM_FIX_MESSAGE, hasFormErrors, requiredError } from '../lib/formErrors'
import * as api from '../../shared/api/client'
import { EMPTY_LIST } from '../lib/empty'
import { useCommit, useDirectoryStore } from '../../features/directory/useDirectoryStore'

export function DraftDialog() {
  const pending = useDirectoryStore((state) => state.pending)
  const setPending = useDirectoryStore((state) => state.setPending)
  const sides = useDirectoryStore((state) => state.data?.sides ?? EMPTY_LIST)
  const commit = useCommit()
  const [name, setName] = useState('')
  const [sideId, setSideId] = useState('')
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (pending) {
      setName('')
      setSideId('')
      setErrors({})
    }
  }, [pending])

  const save = () => {
    const nextErrors = {}
    if (!name.trim()) nextErrors.name = requiredError('Name')
    setErrors(nextErrors)
    if (hasFormErrors(nextErrors)) return
    const work =
      pending?.surface === 'planning'
        ? (userId) =>
            api.createGraphic(userId, {
              name,
              sideId,
              shapeType: pending.shapeType,
              geometry: pending.geometry,
              stampId: pending.stampId,
              symbolId: pending.symbolId,
            })
        : (userId) =>
            api.createFeature(userId, {
              name,
              sideId,
              featureType: pending.featureType,
              geometry: pending.geometry,
              curved: pending.curved,
            })
    commit(work)
      .then(() => setPending(null))
      .catch(() => {})
  }

  return (
    <Dialog open={Boolean(pending)} onClose={() => setPending(null)} fullWidth maxWidth="xs">
      <DialogTitle>{pending?.surface === 'planning' ? 'Keep This Graphic' : 'Keep This Feature'}</DialogTitle>
      <DialogContent>
        <FormErrorSummary errors={errors} message={hasFormErrors(errors) ? FORM_FIX_MESSAGE : ''} />
        <FormTextField fullWidth margin="dense" label="Name" value={name} onChange={(event) => setName(event.target.value)} fieldError={errors.name} required />
        <SearchSelect
          label="Side"
          clearLabel="None"
          options={sides}
          value={sideId}
          onChange={setSideId}
          getOptionLabel={(side) => side.name}
          getOptionValue={(side) => side.id}
        />
      </DialogContent>
      <DialogActions>
        <IconAction label="Cancel" icon={<CloseIcon fontSize="small" />} onClick={() => setPending(null)} />
        <IconAction label="Keep" icon={<SaveOutlinedIcon fontSize="small" />} onClick={save} variant="contained" />
      </DialogActions>
    </Dialog>
  )
}
