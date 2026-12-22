import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Box,
  Stack,
  Typography,
} from '@mui/material'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import { CreateAction } from '../../shared/ui/CreateAction'
import { EntityCard } from '../../shared/ui/EntityCard'
import { IconAction } from '../../shared/ui/IconAction'
import { del, get, post, put } from '../../shared/api/http'
import { sortAlpha } from '../../shared/lib/alphaSort'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { logger } from '../../shared/lib/logger'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { IconField, IconPreview } from '../../shared/ui/IconPicker'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { SideCountryField } from '../../shared/ui/SideCountryField'
import { SideIconColorField, SIDE_ICON_COLOR_FALLBACK } from '../../shared/ui/SideIconColorField'
import { freeCountries } from './sideCountries'
import { LoadingState } from '../../shared/ui/LoadingState'
import { formModeTitle, StickyBack } from '../../shared/ui/StickyBack'
import { FormErrorSummary } from '../../shared/ui/FormErrorSummary'
import { FormTextField } from '../../shared/ui/FormTextField'
import { FORM_FIX_MESSAGE, hasFormErrors, requiredError } from '../../shared/lib/formErrors'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { useToastStore } from '../feedback/useToastStore'
import { useSessionStore } from '../session/useSessionStore'
import { asTheme, selectableThemes } from './themeChoices'

function ThemeField({ themes, value, onChange, holderKind, holderId, error, helperText }) {
  const options = selectableThemes(themes, holderKind, holderId)
  return (
    <SearchSelect
      required
      label="Theme"
      options={options}
      value={value}
      onChange={onChange}
      getOptionLabel={(theme) => theme.name}
      getOptionValue={(theme) => String(theme.id)}
      error={error}
      helperText={helperText}
    />
  )
}

function TeamsList() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const [sides, setSides] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [busyDelete, setBusyDelete] = useState(false)

  const load = useCallback(async () => {
    try {
      const sideRows = await get('/sides')
      setSides(sideRows || EMPTY_LIST)
    } catch (error) {
      setSides(EMPTY_LIST)
      push(error?.message || 'Sides could not be loaded.', 'error')
    }
  }, [push])

  useEffect(() => {
    load()
  }, [load])

  const confirmDelete = async () => {
    if (!deleting) return
    setBusyDelete(true)
    try {
      await del(`/sides/${deleting.id}`)
      push('Side removed.', 'success')
      setDeleting(null)
      await load()
    } catch (error) {
      push(error?.message || 'The side could not be removed.', 'error')
    } finally {
      setBusyDelete(false)
    }
  }

  if (!sides) return <LoadingState label="Loading sides" />

  const countries = sortAlpha(sides.filter((side) => side.kind !== 'alliance'), (side) => side.name)
  const alliances = sortAlpha(sides.filter((side) => side.kind === 'alliance'), (side) => side.name)

  return (
    <Stack spacing={1.25}>
      {!countries.length ? (
        <Box
          sx={{
            py: 6,
            px: 3,
            textAlign: 'center',
            border: 1,
            borderColor: 'divider',
            borderStyle: 'dashed',
            borderRadius: 2,
          }}
        >
          <Typography variant="h6" sx={{ mb: 2 }}>
            No Sides Yet
          </Typography>
          <CreateAction label="Create Side" onClick={() => navigate('/standard/teams/new')} />
        </Box>
      ) : (
        <Stack spacing={0.5}>
          {countries.map((side) => (
            <EntityCard
              key={side.id}
              title={side.name}
              leading={
                <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                  <Box
                    sx={{
                      width: 14,
                      height: 14,
                      borderRadius: '50%',
                      bgcolor: side.colour || 'text.disabled',
                      border: 1,
                      borderColor: 'divider',
                      flexShrink: 0,
                    }}
                  />
                  {side.icon ? <IconPreview path={side.icon} size={18} /> : null}
                </Stack>
              }
              actions={
                <>
                  <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => navigate(`/standard/teams/${side.id}`)} />
                  <IconAction label="Remove" icon={<DeleteOutlinedIcon fontSize="small" />} color="error" disabled={busyDelete} onClick={() => setDeleting(side)} />
                </>
              }
            />
          ))}
        </Stack>
      )}

      {alliances.length ? (
        <Box sx={{ pt: 1 }}>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            Alliances
          </Typography>
          <Stack spacing={0.5}>
            {alliances.map((side) => (
              <Typography key={side.id} variant="body2">
                {side.name}
              </Typography>
            ))}
          </Stack>
        </Box>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Remove Side"
        message={
          deleting
            ? `Remove “${deleting.name}”? This also removes its standard ORBAT when nobody is marked on it.`
            : ''
        }
        confirmLabel="Remove"
        busy={busyDelete}
        onClose={() => {
          if (!busyDelete) setDeleting(null)
        }}
        onConfirm={confirmDelete}
      />
    </Stack>
  )
}

function TeamEditor() {
  const { id } = useParams()
  const isNew = !id || id === 'new'
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const refreshSession = useSessionStore((state) => state.refresh)
  const [themes, setThemes] = useState(EMPTY_LIST)
  const [allCountries, setAllCountries] = useState(EMPTY_LIST)
  const [sides, setSides] = useState(EMPTY_LIST)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [busyDelete, setBusyDelete] = useState(false)
  const [name, setName] = useState('')
  const [colour, setColour] = useState(SIDE_ICON_COLOR_FALLBACK)
  const [icon, setIcon] = useState('')
  const [themeId, setThemeId] = useState('')
  const [country, setCountry] = useState('')
  const [description, setDescription] = useState('')
  const [errors, setErrors] = useState({})

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const [themeRows, countryRows, sideRows] = await Promise.all([
          get('/themes'),
          get('/sides/countries'),
          get('/sides'),
        ])
        if (!live) return
        setThemes((themeRows || EMPTY_LIST).map(asTheme))
        setAllCountries(countryRows || EMPTY_LIST)
        setSides(sideRows || EMPTY_LIST)
        if (isNew) {
          setDescription('')
          setReady(true)
          return
        }
        const side = await get(`/sides/${id}`)
        if (!live) return
        if (!side || side.kind === 'alliance') {
          push('That side was not found.', 'error')
          navigate('/standard/teams', { replace: true })
          return
        }
        setName(side.name || '')
        setColour(side.colour || SIDE_ICON_COLOR_FALLBACK)
        setIcon(side.icon || '')
        setThemeId(side.themeId == null ? '' : String(side.themeId))
        setCountry(side.country || '')
        setDescription(side.description || '')
        setReady(true)
      } catch (error) {
        if (!live) return
        push(error?.message || 'The side could not be opened.', 'error')
        navigate('/standard/teams', { replace: true })
      }
    })()
    return () => {
      live = false
    }
  }, [id, isNew, navigate, push])

  const countryOptions = useMemo(
    () => freeCountries(allCountries, sides, isNew ? null : id),
    [allCountries, sides, isNew, id],
  )

  const save = async () => {
    const nextErrors = {}
    if (!name.trim()) nextErrors.name = requiredError('Name')
    if (!country) nextErrors.country = requiredError('Country')
    if (!themeId) nextErrors.themeId = requiredError('Theme')
    setErrors(nextErrors)
    if (hasFormErrors(nextErrors)) {
      push(FORM_FIX_MESSAGE, 'error')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const body = {
        name: name.trim(),
        description: description || null,
        colour: colour || SIDE_ICON_COLOR_FALLBACK,
        icon: icon || null,
        themeId: Number(themeId),
        country,
      }
      if (isNew) {
        const created = await post('/sides', body)
        logger.info('team.created', { id: created.id, name: body.name })
        push('Side created. Its standard ORBAT root is ready.', 'success')
        await refreshSession().catch(() => {})
        navigate('/standard/teams', { replace: true })
      } else {
        await put(`/sides/${id}`, body)
        logger.info('team.updated', { id })
        push('Side saved.', 'success')
        await refreshSession().catch(() => {})
        navigate('/standard/teams', { replace: true })
      }
    } catch (error) {
      setMessage(error?.message || 'The side could not be saved.')
      push(error?.message || 'The side could not be saved.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const confirmDelete = async () => {
    setBusyDelete(true)
    try {
      await del(`/sides/${id}`)
      push('Side removed.', 'success')
      await refreshSession().catch(() => {})
      navigate('/standard/teams')
    } catch (error) {
      push(error?.message || 'The side could not be removed.', 'error')
      setDeleting(false)
    } finally {
      setBusyDelete(false)
    }
  }

  if (!ready) return <LoadingState label="Opening side" />

  return (
    <Stack spacing={2.5} sx={{ width: '100%', maxWidth: 'none' }}>
      <FormErrorSummary errors={errors} message={message} />
      <StickyBack title={formModeTitle('Side', isNew)} onClick={() => navigate('/standard/teams')} disabled={busy || busyDelete} />
      <FormTextField label="Name" value={name} onChange={(event) => setName(event.target.value)} fullWidth required fieldError={errors.name} />
      <SideCountryField options={countryOptions} value={country} onChange={setCountry} error={Boolean(errors.country)} helperText={errors.country} />
      <SideIconColorField colour={colour} onChange={setColour} />
      <IconField value={icon} onChange={setIcon} />
      <ThemeField
        themes={themes}
        value={themeId}
        onChange={setThemeId}
        holderKind="SIDE"
        holderId={isNew ? undefined : id}
        error={Boolean(errors.themeId)}
        helperText={errors.themeId}
      />
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        <IconAction
          label={busy ? 'Saving…' : isNew ? 'Create Side' : 'Save Side'}
          icon={<SaveOutlinedIcon fontSize="small" />}
          disabled={busy || busyDelete}
          onClick={save}
          variant="contained"
        />
        {!isNew ? (
          <IconAction label="Remove" icon={<DeleteOutlinedIcon fontSize="small" />} color="error" disabled={busy || busyDelete} onClick={() => setDeleting(true)} />
        ) : null}
      </Stack>
      <ConfirmDialog
        open={deleting}
        title="Remove Side"
        message="Remove this side? This also removes its standard ORBAT when nobody is marked on it."
        confirmLabel="Remove"
        busy={busyDelete}
        onClose={() => {
          if (!busyDelete) setDeleting(false)
        }}
        onConfirm={confirmDelete}
      />
    </Stack>
  )
}

export function TeamsListPage() {
  const navigate = useNavigate()
  return (
    <ExerciseLayout actions={<CreateAction label="Create Side" onClick={() => navigate('/standard/teams/new')} />}>
      <TeamsList />
    </ExerciseLayout>
  )
}

export function TeamEditorPage() {
  return (
    <ExerciseLayout>
      <TeamEditor />
    </ExerciseLayout>
  )
}
