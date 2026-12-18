import { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import CloseIcon from '@mui/icons-material/Close'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import { IconField } from '../../shared/ui/IconPicker'
import { IconAction } from '../../shared/ui/IconAction'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { SideCountryField } from '../../shared/ui/SideCountryField'
import { SideIconColorField, SIDE_ICON_COLOR_FALLBACK } from '../../shared/ui/SideIconColorField'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { get } from '../../shared/api/http'
import { freeCountries } from '../admin/sideCountries'
import { asTheme, selectableThemes } from '../admin/themeChoices'
import { FormErrorSummary } from '../../shared/ui/FormErrorSummary'
import { FormTextField } from '../../shared/ui/FormTextField'
import { FORM_FIX_MESSAGE, formError, hasFormErrors, requiredError } from '../../shared/lib/formErrors'

/** Runs an async submit, keeps the dialog open and shows the message when it fails. */
function useSubmit(onSubmit) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (...args) => {
    setBusy(true)
    setError('')
    try {
      await onSubmit(...args)
    } catch (failure) {
      setError(failure?.message || 'The change could not be made.')
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, setError, run }
}

function Shell({ open, title, onClose, busy, error, submitLabel, submitIcon, submitDisabled, onSubmit, children, maxWidth = 'xs' }) {
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth={maxWidth} component="form" noValidate onSubmit={(event) => { event.preventDefault(); onSubmit() }}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {children}
          {error ? <Alert severity="error">{error}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <IconAction label="Cancel" icon={<CloseIcon fontSize="small" />} onClick={onClose} disabled={busy} />
        <IconAction
          type="submit"
          label={busy ? 'Working' : submitLabel}
          icon={submitIcon || <SaveOutlinedIcon fontSize="small" />}
          variant="contained"
          disabled={busy}
        />
      </DialogActions>
    </Dialog>
  )
}

/** Add a child (name + type) or rename (name only). */
export function NodeNameDialog({ open, title, submitLabel = 'Save', initialName = '', initialTypeId = '', nodeTypes = EMPTY_LIST, withType = false, onClose, onSubmit }) {
  const [name, setName] = useState(initialName)
  const [typeId, setTypeId] = useState(initialTypeId)
  const [fieldErrors, setFieldErrors] = useState({})
  const { busy, error, setError, run } = useSubmit(onSubmit)
  useEffect(() => {
    if (open) {
      setName(initialName)
      setTypeId(initialTypeId)
      setError('')
      setFieldErrors({})
    }
  }, [open, initialName, initialTypeId, setError])
  return (
    <Shell open={open} title={title} onClose={onClose} busy={busy} error={error} submitLabel={submitLabel} submitIcon={<SaveOutlinedIcon fontSize="small" />} onSubmit={() => {
      const nextErrors = {}
      if (!name.trim()) nextErrors.name = requiredError('Name')
      setFieldErrors(nextErrors)
      if (hasFormErrors(nextErrors)) {
        setError(FORM_FIX_MESSAGE)
        return
      }
      run({ name: name.trim(), nodeTypeId: typeId === '' ? null : typeId })
    }}>
      <FormErrorSummary errors={fieldErrors} />
      <FormTextField autoFocus required label="Name" value={name} onChange={(event) => setName(event.target.value)} slotProps={{ htmlInput: { maxLength: 200 } }} fieldError={fieldErrors.name} />
      {withType ? (
        <SearchSelect
          label="Node Type"
          clearLabel="None"
          options={nodeTypes}
          value={typeId}
          onChange={setTypeId}
          getOptionLabel={(type) => type.name}
          getOptionValue={(type) => type.id}
        />
      ) : null}
    </Shell>
  )
}

/** Creates or updates a user bound to a saved standard ORBAT node. An empty theme inherits the side theme. */
export function MarkAsUserDialog({ open, node, user, roles = EMPTY_LIST, themes = EMPTY_LIST, sideId = null, onClose, onSubmit }) {
  const editing = Boolean(user)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [roleIds, setRoleIds] = useState([])
  const [themeId, setThemeId] = useState('')
  const [iconPath, setIconPath] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const { busy, error, setError, run } = useSubmit(onSubmit)
  const free = selectableThemes(themes, 'USER', user?.id ?? null)
  useEffect(() => {
    if (open) {
      setName(user?.name || node?.name || '')
      setPassword('')
      setRoleIds(Array.isArray(user?.roleIds) ? user.roleIds : [])
      setThemeId(user?.themeId == null || user?.themeId === '' ? '' : String(user.themeId))
      setIconPath(user?.iconPath || '')
      setError('')
      setFieldErrors({})
    }
  }, [open, node, user, setError])
  return (
    <Shell
      open={open}
      title={editing ? 'Edit User' : 'Create User'}
      submitLabel={editing ? 'Save User' : 'Create User'}
      submitIcon={editing ? <SaveOutlinedIcon fontSize="small" /> : <AddIcon fontSize="small" />}
      onClose={onClose}
      busy={busy}
      error={error}
      onSubmit={() => {
        const nextErrors = {}
        if (!name.trim()) nextErrors.name = requiredError('User Name')
        if (!editing && password.length < 3) nextErrors.password = formError('Password must be at least 3 characters.')
        if (editing && password.length > 0 && password.length < 3) nextErrors.password = formError('Password must be at least 3 characters.')
        if (!roleIds.length) nextErrors.roleIds = requiredError('Roles')
        setFieldErrors(nextErrors)
        if (hasFormErrors(nextErrors)) {
          setError(FORM_FIX_MESSAGE)
          return
        }
        run({ name: name.trim(), password, roleIds, themeId: themeId === '' ? null : Number(themeId), iconPath: iconPath || null })
      }}
    >
      <FormErrorSummary errors={fieldErrors} />
      <FormTextField autoFocus required label="User Name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" fieldError={fieldErrors.name} />
      <FormTextField required={!editing} type="password" label={editing ? 'New Password' : 'Password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" fieldError={fieldErrors.password} />
      <SearchSelect
        label="Override Theme"
        clearLabel="Inherit the side theme"
        options={free}
        value={themeId}
        onChange={setThemeId}
        getOptionLabel={(theme) => theme.name}
        getOptionValue={(theme) => String(theme.id)}
      />
      <SearchSelect
        multiple
        required
        label="Roles"
        options={roles}
        value={roleIds}
        onChange={setRoleIds}
        getOptionLabel={(role) => role.name}
        getOptionValue={(role) => role.id}
        noOptionsText="No Roles Are Available To You."
        error={Boolean(fieldErrors.roleIds)}
        helperText={fieldErrors.roleIds}
      />
      <IconField label="Symbol" value={iconPath} onChange={setIconPath} sideId={sideId} />
    </Shell>
  )
}

/** Creates a side with the same fields as Standard Data. The standard ORBAT root is created with the side. */
export function ForceDialog({ open, themes = EMPTY_LIST, onClose, onSubmit }) {
  const [name, setName] = useState('')
  const [colour, setColour] = useState(SIDE_ICON_COLOR_FALLBACK)
  const [icon, setIcon] = useState('')
  const [themeId, setThemeId] = useState('')
  const [country, setCountry] = useState('')
  const [countries, setCountries] = useState(EMPTY_LIST)
  const [sides, setSides] = useState(EMPTY_LIST)
  const [fieldErrors, setFieldErrors] = useState({})
  const { busy, error, setError, run } = useSubmit(onSubmit)
  const free = selectableThemes(themes, 'SIDE', null)
  const countryOptions = useMemo(() => freeCountries(countries, sides, null), [countries, sides])
  useEffect(() => {
    if (!open) return undefined
    setName('')
    setColour(SIDE_ICON_COLOR_FALLBACK)
    setIcon('')
    setThemeId('')
    setCountry('')
    setError('')
    setFieldErrors({})
    let live = true
    Promise.all([get('/sides/countries'), get('/sides')])
      .then(([countryRows, sideRows]) => {
        if (!live) return
        setCountries(countryRows || EMPTY_LIST)
        setSides(sideRows || EMPTY_LIST)
      })
      .catch((failure) => {
        if (!live) return
        setCountries(EMPTY_LIST)
        setSides(EMPTY_LIST)
        setError(failure?.message || 'Countries could not be loaded.')
      })
    return () => {
      live = false
    }
  }, [open, setError])
  return (
    <Shell
      open={open}
      title="Create Side"
      submitLabel="Create Side"
      submitIcon={<AddIcon fontSize="small" />}
      onClose={onClose}
      busy={busy}
      error={error}
      onSubmit={() => {
        const nextErrors = {}
        if (!name.trim()) nextErrors.name = requiredError('Name')
        if (!country) nextErrors.country = requiredError('Country')
        if (!themeId) nextErrors.themeId = requiredError('Theme')
        setFieldErrors(nextErrors)
        if (hasFormErrors(nextErrors)) {
          setError(FORM_FIX_MESSAGE)
          return
        }
        run({
          name: name.trim(),
          colour,
          icon: icon || null,
          themeId: Number(themeId),
          country,
          description: '',
        })
      }}
    >
      <FormErrorSummary errors={fieldErrors} />
      <FormTextField autoFocus required label="Name" value={name} onChange={(event) => setName(event.target.value)} fieldError={fieldErrors.name} />
      <SideCountryField options={countryOptions} value={country} onChange={setCountry} error={Boolean(fieldErrors.country)} helperText={fieldErrors.country} />
      <SideIconColorField colour={colour} onChange={setColour} />
      <IconField value={icon} onChange={setIcon} />
      <SearchSelect
        required
        label="Theme"
        options={free}
        value={themeId}
        onChange={setThemeId}
        getOptionLabel={(theme) => theme.name}
        getOptionValue={(theme) => String(theme.id)}
        noOptionsText="No Free Themes"
        error={Boolean(fieldErrors.themeId)}
        helperText={fieldErrors.themeId}
      />
      {free.length ? null : <Typography variant="caption" color="text.secondary">No Free Themes</Typography>}
    </Shell>
  )
}

/** Adds one playing side: a single country, or an alliance of countries. */
export function PlayingSideDialog({
  open,
  sides = EMPTY_LIST,
  themes = EMPTY_LIST,
  allowSingle = true,
  allowAlliance = true,
  onClose,
  onSingle,
  onAlliance,
}) {
  const [kind, setKind] = useState('single')
  const [sideId, setSideId] = useState('')
  const [name, setName] = useState('')
  const [colour, setColour] = useState(SIDE_ICON_COLOR_FALLBACK)
  const [icon, setIcon] = useState('')
  const [themeId, setThemeId] = useState('')
  const [members, setMembers] = useState([])
  const [fieldErrors, setFieldErrors] = useState({})
  const { busy, error, setError, run } = useSubmit(async (payload) => {
    if (payload.kind === 'single') await onSingle(payload.sideId)
    else await onAlliance(payload.body)
  })
  const free = selectableThemes(themes.map(asTheme), 'SIDE', null)
  const showChoice = allowSingle && allowAlliance

  useEffect(() => {
    if (!open) return
    setKind(allowSingle ? 'single' : 'alliance')
    setSideId(sides[0]?.id ?? '')
    setName('')
    setColour(SIDE_ICON_COLOR_FALLBACK)
    setIcon('')
    setThemeId('')
    setMembers([])
    setError('')
    setFieldErrors({})
  }, [open, allowSingle, sides, setError])

  const single = kind === 'single'

  return (
    <Shell
      open={open}
      title="Create Side"
      submitLabel="Create Side"
      submitIcon={<AddIcon fontSize="small" />}
      onClose={onClose}
      busy={busy}
      error={error}
      onSubmit={() => {
        const nextErrors = {}
        if (single) {
          if (!sideId) nextErrors.sideId = requiredError('Side')
        } else {
          if (!name.trim()) nextErrors.name = requiredError('Alliance Name')
          if (!themeId) nextErrors.themeId = requiredError('Theme')
          if (members.length < 1) nextErrors.members = requiredError('Member Sides')
        }
        setFieldErrors(nextErrors)
        if (hasFormErrors(nextErrors)) {
          setError(FORM_FIX_MESSAGE)
          return
        }
        run(single
          ? { kind: 'single', sideId }
          : { kind: 'alliance', body: { name: name.trim(), colour, icon: icon || null, themeId: themeId === '' ? null : Number(themeId), memberSideIds: members } })
      }}
    >
      <FormErrorSummary errors={fieldErrors} />
      {showChoice ? (
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          value={kind}
          onChange={(_, next) => {
            if (next) setKind(next)
          }}
          aria-label="Kind of side"
          sx={{ '& .MuiToggleButton-root': { textTransform: 'none' } }}
        >
          <ToggleButton value="single">Single Side</ToggleButton>
          <ToggleButton value="alliance">Alliance</ToggleButton>
        </ToggleButtonGroup>
      ) : null}
      {single ? (
        sides.length ? (
          <SearchSelect
            required
            label="Side"
            options={sides}
            value={sideId}
            onChange={setSideId}
            getOptionLabel={(side) => side.name}
            getOptionValue={(side) => side.id}
            error={Boolean(fieldErrors.sideId)}
            helperText={fieldErrors.sideId}
          />
        ) : (
          <Typography variant="body2" color="text.secondary">Every Side Is Already Playing In This Game.</Typography>
        )
      ) : (
        <>
          <FormTextField autoFocus required label="Alliance Name" value={name} onChange={(event) => setName(event.target.value)} fieldError={fieldErrors.name} />
          <SideIconColorField colour={colour} onChange={setColour} />
          <IconField value={icon} onChange={setIcon} />
          <SearchSelect
            required
            label="Theme"
            options={free}
            value={themeId}
            onChange={setThemeId}
            getOptionLabel={(theme) => theme.name}
            getOptionValue={(theme) => theme.id}
            error={Boolean(fieldErrors.themeId)}
            helperText={fieldErrors.themeId}
          />
          <SearchSelect
            multiple
            required
            label="Member Sides"
            options={sides}
            value={members}
            onChange={setMembers}
            error={Boolean(fieldErrors.members)}
            helperText={fieldErrors.members}
            getOptionLabel={(side) => side.name}
            getOptionValue={(side) => side.id}
            noOptionsText="Every side is already playing in this game."
          />
        </>
      )}
    </Shell>
  )
}
