import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Autocomplete,
  Box,
  Chip,
  Divider,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import AttachFileIcon from '@mui/icons-material/AttachFile'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import { FunctionalityCodes, hasFunctionality } from '../../shared/auth/functionalityCodes'
import { isSideBound, primarySideId } from '../../shared/auth/sessionScope'
import { del, get, post, put } from '../../shared/api/http'
import { formatDateTime } from '../../shared/lib/formatDateTime'
import { sortAlpha } from '../../shared/lib/alphaSort'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { CollapsibleField } from '../../shared/ui/CollapsibleField'
import { CreateAction } from '../../shared/ui/CreateAction'
import { EmptyState } from '../../shared/ui/EmptyState'
import { IconAction } from '../../shared/ui/IconAction'
import { LoadingState } from '../../shared/ui/LoadingState'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { RichTextEditor } from '../../shared/ui/richtext/RichTextEditor'
import { RichTextView, richTextPlain } from '../../shared/ui/richtext/RichTextView'
import { useToastStore } from '../feedback/useToastStore'
import { useSessionStore } from '../session/useSessionStore'
import { formModeTitle, StickyBack } from '../../shared/ui/StickyBack'
import { FormErrorSummary } from '../../shared/ui/FormErrorSummary'
import { FORM_FIX_MESSAGE, hasFormErrors, requiredError } from '../../shared/lib/formErrors'
import { ExerciseLayout } from './ExerciseLayout'
import { ExerciseFileAttachments, uploadExerciseFiles } from './ExerciseFileAttachments'

function toLocalInput(value) {
  if (!value) return ''
  const text = String(value)
  if (text.length >= 16) return text.slice(0, 16)
  return text
}

export function RmExecutiveDirectivesPage() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canWrite = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_RM_DIRECTIVES)
  const lockToActive = !canWrite && !hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_SCENARIO)
  const [searchParams, setSearchParams] = useSearchParams()
  const scenarioId = lockToActive
    ? (session?.activeScenarioId || '')
    : (searchParams.get('scenarioId') || session?.activeScenarioId || '')
  const [scenarios, setScenarios] = useState(lockToActive ? EMPTY_LIST : null)
  const [items, setItems] = useState(null)

  useEffect(() => {
    if (lockToActive) return undefined
    let live = true
    ;(async () => {
      try {
        const rows = (await get('/scenarios')) || EMPTY_LIST
        if (!live) return
        setScenarios(rows)
        if (!scenarioId && rows[0]) {
          setSearchParams({ scenarioId: String(rows[0].id) }, { replace: true })
        }
      } catch (error) {
        if (!live) return
        setScenarios(EMPTY_LIST)
        push(error?.message || 'Scenarios could not be loaded.', 'error')
      }
    })()
    return () => { live = false }
  }, [lockToActive, push, scenarioId, setSearchParams])

  useEffect(() => {
    if (!scenarioId) {
      setItems(EMPTY_LIST)
      return undefined
    }
    let live = true
    setItems(null)
    get(`/scenarios/${scenarioId}/directives`)
      .then((rows) => {
        if (live) setItems(Array.isArray(rows) ? rows : EMPTY_LIST)
      })
      .catch((error) => {
        if (!live) return
        setItems(EMPTY_LIST)
        push(error?.message || 'Directives could not be loaded.', 'error')
      })
    return () => { live = false }
  }, [push, scenarioId])

  if (!scenarios) return <LoadingState label="Loading scenarios" />

  return (
    <ExerciseLayout
      actions={
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          {lockToActive ? null : (
            <SearchSelect
              size="small"
              label="Scenario"
              options={scenarios}
              value={scenarioId}
              onChange={(id) => setSearchParams(id ? { scenarioId: String(id) } : {}, { replace: true })}
              getOptionLabel={(row) => row.name}
              getOptionValue={(row) => String(row.id)}
              noOptionsText="No scenarios"
              sx={{ minWidth: 220 }}
            />
          )}
          {canWrite && scenarioId ? (
            <CreateAction
              label="Create RM Executive Directive"
              onClick={() => navigate(`/exercise/rm-executive-directives/new?scenarioId=${scenarioId}`)}
            />
          ) : null}
        </Stack>
      }
    >
      {!scenarioId ? (
        <EmptyState title={lockToActive ? 'No active scenario' : 'Choose a scenario'} />
      ) : items == null ? (
        <LoadingState label="Loading directives" />
      ) : !items.length ? (
        <EmptyState title="No RM Executive Directives yet" />
      ) : (
        <List disablePadding sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}>
          {items.map((item, index) => (
            <Box key={item.id}>
              {index > 0 ? <Divider /> : null}
              <ListItemButton
                onClick={() => navigate(`/exercise/rm-executive-directives/${item.id}?scenarioId=${scenarioId}`)}
                sx={{ py: 1.25, px: 2 }}
              >
                <ListItemText
                  primary={
                    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                        {item.sideName || 'Unassigned Side'}
                      </Typography>
                      {item.dateTime ? (
                        <Typography variant="caption" color="text.secondary">
                          {formatDateTime(item.dateTime)}
                        </Typography>
                      ) : null}
                      {item.attachedFile ? (
                        <Chip
                          size="small"
                          icon={<AttachFileIcon fontSize="small" />}
                          label={item.attachedFile}
                          variant="outlined"
                        />
                      ) : null}
                    </Stack>
                  }
                  secondary={richTextPlain(item.directive, 120) || 'No directive details entered yet.'}
                />
              </ListItemButton>
            </Box>
          ))}
        </List>
      )}
    </ExerciseLayout>
  )
}

export function RmExecutiveDirectivesEditorPage() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canWrite = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_RM_DIRECTIVES)
  const bound = isSideBound(session)
  const boundId = primarySideId(session)
  const isNew = !id || id === 'new'
  const scenarioId = searchParams.get('scenarioId') || ''
  const listPath = scenarioId
    ? `/exercise/rm-executive-directives?scenarioId=${scenarioId}`
    : '/exercise/rm-executive-directives'

  const [sides, setSides] = useState([])
  const [sideId, setSideId] = useState(() => (bound && boundId ? boundId : ''))
  const [dateTime, setDateTime] = useState('')
  const [directive, setDirective] = useState('')
  const [pendingFiles, setPendingFiles] = useState([])
  const [loaded, setLoaded] = useState(isNew)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [errors, setErrors] = useState({})

  useEffect(() => {
    let live = true
    get('/sides')
      .then((rows) => {
        if (!live || !Array.isArray(rows)) return
        const countries = rows.filter((side) => side.kind === 'side')
        setSides(countries)
        if (isNew && !sideId) {
          if (bound && boundId) setSideId(boundId)
          else if (countries.length === 1) setSideId(String(countries[0].id))
        }
      })
      .catch(() => {})
    return () => { live = false }
  }, [bound, boundId, isNew, sideId])

  useEffect(() => {
    if (isNew) return undefined
    let live = true
    setLoaded(false)
    get(`/directives/${id}`)
      .then((row) => {
        if (!live) return
        setSideId(row.sideId == null ? '' : String(row.sideId))
        setDateTime(toLocalInput(row.dateTime))
        setDirective(row.directive || '')
        setLoaded(true)
      })
      .catch((err) => {
        if (!live) return
        push(err?.message || 'Directive could not be loaded.', 'error')
        navigate(listPath)
      })
    return () => { live = false }
  }, [id, isNew, listPath, navigate, push])

  const onSave = async (event) => {
    event.preventDefault()
    if (!canWrite) return
    const nextErrors = {}
    if (!scenarioId && isNew) nextErrors.scenarioId = requiredError('Scenario')
    if (!sideId) nextErrors.sideId = requiredError('Side')
    setErrors(nextErrors)
    if (hasFormErrors(nextErrors)) {
      setError(FORM_FIX_MESSAGE)
      return
    }
    setBusy(true)
    setError('')
    try {
      const body = {
        sideId: Number(sideId),
        dateTime: dateTime || null,
        directive: directive || null,
      }
      let savedId = id
      if (isNew) {
        const created = await post(`/scenarios/${scenarioId}/directives`, body)
        savedId = created.id
      } else {
        await put(`/directives/${id}`, body)
      }
      if (pendingFiles.length) {
        await uploadExerciseFiles(`/directives/${savedId}`, pendingFiles)
      }
      push(isNew ? 'RM Executive Directive created.' : 'RM Executive Directive updated.', 'success')
      navigate(listPath)
    } catch (err) {
      setError(err?.message || 'The directive could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  const onDelete = async () => {
    if (isNew || !canWrite) return
    setBusy(true)
    try {
      await del(`/directives/${id}`)
      push('RM Executive Directive deleted.', 'info')
      navigate(listPath)
    } catch (err) {
      push(err?.message || 'The directive could not be deleted.', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!loaded) return <LoadingState label="Loading directive" />

  return (
    <ExerciseLayout>
      <Stack component="form" noValidate onSubmit={onSave} spacing={2}>
        <FormErrorSummary errors={errors} message={error} />

        <StickyBack title={formModeTitle('RM Executive Directive', isNew)} onClick={() => navigate(listPath)} />

        {bound || sides.length <= 1 ? null : (
          <SearchSelect
            required
            label="Side"
            options={sides}
            value={sideId}
            onChange={(next) => {
              setSideId(next)
              setError('')
            }}
            getOptionLabel={(side) => side.name}
            getOptionValue={(side) => String(side.id)}
            noOptionsText="No Sides Available"
            disabled={!canWrite || busy}
            error={Boolean(errors.sideId)}
            helperText={errors.sideId}
          />
        )}

        <TextField
          type="datetime-local"
          label="Date And Time"
          value={dateTime}
          onChange={(event) => setDateTime(event.target.value)}
          fullWidth
          disabled={!canWrite || busy}
          slotProps={{
            inputLabel: { shrink: true },
            htmlInput: { placeholder: '' },
          }}
        />

        <CollapsibleField title="RM Executive Directive" defaultOpen={false}>
          {canWrite ? (
            <RichTextEditor
              label=""
              value={directive}
              onChange={setDirective}
              minHeight={140}
            />
          ) : (
            <RichTextView html={directive} empty="No directive details entered yet." />
          )}
        </CollapsibleField>

        {isNew ? (
          <ExerciseFileAttachments
            pendingFiles={pendingFiles}
            onPendingFilesChange={setPendingFiles}
            canWrite={canWrite}
            disabled={busy}
          />
        ) : (
          <ExerciseFileAttachments filesBasePath={`/directives/${id}`} canWrite={canWrite} disabled={busy} />
        )}

        {canWrite ? (
          <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
            {!isNew ? (
              <IconAction
                label="Delete"
                icon={<DeleteOutlinedIcon fontSize="small" />}
                color="error"
                disabled={busy}
                onClick={onDelete}
              />
            ) : null}
            <IconAction
              type="submit"
              label={busy ? 'Saving' : 'Save'}
              icon={<SaveOutlinedIcon fontSize="small" />}
              variant="contained"
              disabled={busy}
            />
          </Stack>
        ) : null}
      </Stack>
    </ExerciseLayout>
  )
}

export function NationalTerrainPage() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canWrite = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_NATIONAL_AIM)
  const lockToActive = !canWrite && !hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_GAME)
  const [searchParams, setSearchParams] = useSearchParams()
  const scenarioId = lockToActive
    ? (session?.activeScenarioId || '')
    : (searchParams.get('scenarioId') || session?.activeScenarioId || '')
  const gameId = lockToActive
    ? (session?.activeGame?.id || '')
    : (searchParams.get('gameId') || session?.activeGame?.id || '')
  const [scenarios, setScenarios] = useState(lockToActive ? EMPTY_LIST : null)
  const [games, setGames] = useState(EMPTY_LIST)
  const [items, setItems] = useState(null)

  useEffect(() => {
    if (lockToActive) return undefined
    let live = true
    ;(async () => {
      try {
        const rows = (await get('/scenarios')) || EMPTY_LIST
        if (!live) return
        setScenarios(rows)
        if (!scenarioId && rows[0]) {
          setSearchParams({ scenarioId: String(rows[0].id) }, { replace: true })
        }
      } catch (error) {
        if (!live) return
        setScenarios(EMPTY_LIST)
        push(error?.message || 'Scenarios could not be loaded.', 'error')
      }
    })()
    return () => { live = false }
  }, [lockToActive, push, scenarioId, setSearchParams])

  useEffect(() => {
    if (lockToActive) {
      setGames(EMPTY_LIST)
      return undefined
    }
    if (!scenarioId) {
      setGames(EMPTY_LIST)
      return undefined
    }
    let live = true
    get(`/scenarios/${scenarioId}/games`)
      .then((rows) => {
        if (!live) return
        const list = Array.isArray(rows) ? rows : EMPTY_LIST
        setGames(list)
        if (!gameId && list[0]) {
          setSearchParams({ scenarioId: String(scenarioId), gameId: String(list[0].id) }, { replace: true })
        }
      })
      .catch(() => {
        if (live) setGames(EMPTY_LIST)
      })
    return () => { live = false }
  }, [gameId, lockToActive, scenarioId, setSearchParams])

  useEffect(() => {
    if (!gameId) {
      setItems(EMPTY_LIST)
      return undefined
    }
    let live = true
    setItems(null)
    get(`/games/${gameId}/aims`)
      .then((rows) => {
        if (live) setItems(Array.isArray(rows) ? rows : EMPTY_LIST)
      })
      .catch((error) => {
        if (!live) return
        setItems(EMPTY_LIST)
        push(error?.message || 'Aims could not be loaded.', 'error')
      })
    return () => { live = false }
  }, [gameId, push])

  if (!scenarios) return <LoadingState label="Loading scenarios" />

  return (
    <ExerciseLayout
      actions={
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          {lockToActive ? null : (
            <>
              <SearchSelect
                size="small"
                label="Scenario"
                options={scenarios}
                value={scenarioId}
                onChange={(id) => setSearchParams(id ? { scenarioId: String(id) } : {}, { replace: true })}
                getOptionLabel={(row) => row.name}
                getOptionValue={(row) => String(row.id)}
                noOptionsText="No scenarios"
                sx={{ minWidth: 200 }}
              />
              <SearchSelect
                size="small"
                label="Game"
                options={games}
                value={gameId}
                onChange={(id) => setSearchParams({
                  ...(scenarioId ? { scenarioId: String(scenarioId) } : {}),
                  ...(id ? { gameId: String(id) } : {}),
                }, { replace: true })}
                getOptionLabel={(row) => row.name}
                getOptionValue={(row) => String(row.id)}
                noOptionsText="No games"
                sx={{ minWidth: 200 }}
              />
            </>
          )}
          {canWrite && gameId ? (
            <CreateAction
              label="Create National And Military Aim"
              onClick={() => navigate(`/exercise/national-terrain/new?scenarioId=${scenarioId}&gameId=${gameId}`)}
            />
          ) : null}
        </Stack>
      }
    >
      {!gameId ? (
        <EmptyState title={lockToActive ? 'No active game' : 'Choose a game'} />
      ) : items == null ? (
        <LoadingState label="Loading aims" />
      ) : !items.length ? (
        <EmptyState title="No National and Military Aims yet" />
      ) : (
        <List disablePadding sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}>
          {items.map((item, index) => (
            <Box key={item.id}>
              {index > 0 ? <Divider /> : null}
              <ListItemButton
                onClick={() => navigate(`/exercise/national-terrain/${item.id}?scenarioId=${scenarioId}&gameId=${gameId}`)}
                sx={{ py: 1.25, px: 2 }}
              >
                <ListItemText
                  primary={
                    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                        {item.sideName || 'Unassigned Side'}
                      </Typography>
                      {item.attachedFile ? (
                        <Chip
                          size="small"
                          icon={<AttachFileIcon fontSize="small" />}
                          label={item.attachedFile}
                          variant="outlined"
                        />
                      ) : null}
                    </Stack>
                  }
                  secondary={
                    richTextPlain(item.nationalAim, 120)
                    || richTextPlain(item.militaryAim, 120)
                    || 'No aim details entered yet.'
                  }
                />
              </ListItemButton>
            </Box>
          ))}
        </List>
      )}
    </ExerciseLayout>
  )
}

export function NationalTerrainEditorPage() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canWrite = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_NATIONAL_AIM)
  const bound = isSideBound(session)
  const boundId = primarySideId(session)
  const isNew = !id || id === 'new'
  const scenarioId = searchParams.get('scenarioId') || ''
  const gameId = searchParams.get('gameId') || ''
  const listPath = `/exercise/national-terrain${scenarioId || gameId
    ? `?${new URLSearchParams({
      ...(scenarioId ? { scenarioId } : {}),
      ...(gameId ? { gameId } : {}),
    }).toString()}`
    : ''}`

  const [sides, setSides] = useState([])
  const [sideId, setSideId] = useState(() => (bound && boundId ? boundId : ''))
  const [nationalAim, setNationalAim] = useState('')
  const [militaryAim, setMilitaryAim] = useState('')
  const [pendingFiles, setPendingFiles] = useState([])
  const [loaded, setLoaded] = useState(isNew)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [errors, setErrors] = useState({})

  useEffect(() => {
    let live = true
    get('/sides')
      .then((rows) => {
        if (!live || !Array.isArray(rows)) return
        const countries = rows.filter((side) => side.kind === 'side')
        setSides(countries)
        if (isNew && !sideId) {
          if (bound && boundId) setSideId(boundId)
          else if (countries.length === 1) setSideId(String(countries[0].id))
        }
      })
      .catch(() => {})
    return () => { live = false }
  }, [bound, boundId, isNew, sideId])

  useEffect(() => {
    if (isNew) return undefined
    let live = true
    setLoaded(false)
    get(`/aims/${id}`)
      .then((row) => {
        if (!live) return
        setSideId(row.sideId == null ? '' : String(row.sideId))
        setNationalAim(row.nationalAim || '')
        setMilitaryAim(row.militaryAim || '')
        setLoaded(true)
      })
      .catch((err) => {
        if (!live) return
        push(err?.message || 'Aim could not be loaded.', 'error')
        navigate(listPath)
      })
    return () => { live = false }
  }, [id, isNew, listPath, navigate, push])

  const onSave = async (event) => {
    event.preventDefault()
    if (!canWrite) return
    const nextErrors = {}
    if (!gameId && isNew) nextErrors.gameId = requiredError('Game')
    if (!sideId) nextErrors.sideId = requiredError('Side')
    setErrors(nextErrors)
    if (hasFormErrors(nextErrors)) {
      setError(FORM_FIX_MESSAGE)
      return
    }
    setBusy(true)
    setError('')
    try {
      const body = {
        sideId: Number(sideId),
        nationalAim: nationalAim || null,
        militaryAim: militaryAim || null,
      }
      let savedId = id
      if (isNew) {
        const created = await post(`/games/${gameId}/aims`, body)
        savedId = created.id
      } else {
        await put(`/aims/${id}`, body)
      }
      if (pendingFiles.length) {
        await uploadExerciseFiles(`/aims/${savedId}`, pendingFiles)
      }
      push(isNew ? 'National and Military Aim created.' : 'National and Military Aim updated.', 'success')
      navigate(listPath)
    } catch (err) {
      setError(err?.message || 'The aim could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  const onDelete = async () => {
    if (isNew || !canWrite) return
    setBusy(true)
    try {
      await del(`/aims/${id}`)
      push('National and Military Aim deleted.', 'info')
      navigate(listPath)
    } catch (err) {
      push(err?.message || 'The aim could not be deleted.', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!loaded) return <LoadingState label="Loading aim" />

  return (
    <ExerciseLayout>
      <Stack component="form" noValidate onSubmit={onSave} spacing={2}>
        <FormErrorSummary errors={errors} message={error} />

        <StickyBack title={formModeTitle('National And Military Aim', isNew)} onClick={() => navigate(listPath)} />

        {bound || sides.length <= 1 ? null : (
          <SearchSelect
            required
            label="Side"
            options={sides}
            value={sideId}
            onChange={(next) => {
              setSideId(next)
              setError('')
            }}
            getOptionLabel={(side) => side.name}
            getOptionValue={(side) => String(side.id)}
            noOptionsText="No Sides Available"
            disabled={!canWrite || busy}
            error={Boolean(errors.sideId)}
            helperText={errors.sideId}
          />
        )}

        <CollapsibleField title="National Aim" defaultOpen={false}>
          {canWrite ? (
            <RichTextEditor
              label=""
              value={nationalAim}
              onChange={setNationalAim}
              minHeight={130}
            />
          ) : (
            <RichTextView html={nationalAim} empty="No national aim entered yet." />
          )}
        </CollapsibleField>

        <CollapsibleField title="Military Aim" defaultOpen={false}>
          {canWrite ? (
            <RichTextEditor
              label=""
              value={militaryAim}
              onChange={setMilitaryAim}
              minHeight={130}
            />
          ) : (
            <RichTextView html={militaryAim} empty="No military aim entered yet." />
          )}
        </CollapsibleField>

        {isNew ? (
          <ExerciseFileAttachments
            pendingFiles={pendingFiles}
            onPendingFilesChange={setPendingFiles}
            canWrite={canWrite}
            disabled={busy}
          />
        ) : (
          <ExerciseFileAttachments filesBasePath={`/aims/${id}`} canWrite={canWrite} disabled={busy} />
        )}

        {canWrite ? (
          <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
            {!isNew ? (
              <IconAction
                label="Delete"
                icon={<DeleteOutlinedIcon fontSize="small" />}
                color="error"
                disabled={busy}
                onClick={onDelete}
              />
            ) : null}
            <IconAction
              type="submit"
              label={busy ? 'Saving' : 'Save'}
              icon={<SaveOutlinedIcon fontSize="small" />}
              variant="contained"
              disabled={busy}
            />
          </Stack>
        ) : null}
      </Stack>
    </ExerciseLayout>
  )
}

export function CoscInstructionsPage() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canWrite = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_COSC_INSTRUCTIONS)
  const gameId = session?.activeGame?.id || ''
  const [items, setItems] = useState(null)

  useEffect(() => {
    if (!gameId) {
      setItems(EMPTY_LIST)
      return undefined
    }
    let live = true
    setItems(null)
    get(`/games/${gameId}/cosc-instructions`)
      .then((rows) => {
        if (live) setItems(Array.isArray(rows) ? rows : EMPTY_LIST)
      })
      .catch((error) => {
        if (!live) return
        setItems(EMPTY_LIST)
        push(error?.message || 'COSC instructions could not be loaded.', 'error')
      })
    return () => { live = false }
  }, [gameId, push])

  return (
    <ExerciseLayout
      actions={
        gameId && canWrite ? (
          <CreateAction
            label="Create COSC Instruction"
            onClick={() => navigate(`/exercise/cosc-instructions/new?gameId=${gameId}`)}
          />
        ) : null
      }
    >
      {!gameId ? (
        <EmptyState title="No active game" />
      ) : items == null ? (
        <LoadingState label="Loading COSC instructions" />
      ) : !items.length ? (
        <EmptyState title="No COSC instructions yet" />
      ) : (
        <List disablePadding sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}>
          {items.map((item, index) => (
            <Box key={item.id}>
              {index > 0 ? <Divider /> : null}
              <ListItemButton
                onClick={() => navigate(`/exercise/cosc-instructions/${item.id}?gameId=${gameId}`)}
                sx={{ py: 1.25, px: 2 }}
              >
                <ListItemText
                  primary={
                    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                        {item.theatreLabel || item.theatrePlayingNodeId}
                      </Typography>
                      {item.issueDateTime ? (
                        <Typography variant="caption" color="text.secondary">
                          {formatDateTime(item.issueDateTime)}
                        </Typography>
                      ) : null}
                    </Stack>
                  }
                  secondary={richTextPlain(item.missionStatement, 100) || 'No mission statement yet.'}
                />
              </ListItemButton>
            </Box>
          ))}
        </List>
      )}
    </ExerciseLayout>
  )
}

export function CoscInstructionsEditorPage() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canWrite = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_COSC_INSTRUCTIONS)
  const isNew = !id || id === 'new'
  const gameId = searchParams.get('gameId') || session?.activeGame?.id || ''
  const listPath = gameId ? `/exercise/cosc-instructions?gameId=${gameId}` : '/exercise/cosc-instructions'

  const [theatres, setTheatres] = useState(EMPTY_LIST)
  const [theatreId, setTheatreId] = useState('')
  const [theatreLabel, setTheatreLabel] = useState('')
  const [issueDateTime, setIssueDateTime] = useState('')
  const [missionStatement, setMissionStatement] = useState('')
  const [coordInstructions, setCoordInstructions] = useState('')
  const [specialInstructions, setSpecialInstructions] = useState('')
  const [remarks, setRemarks] = useState('')
  const [pendingFiles, setPendingFiles] = useState([])
  const [loaded, setLoaded] = useState(isNew)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (isNew && !canWrite) {
      push('You can only read COSC instructions.', 'error')
      navigate(listPath)
    }
  }, [canWrite, isNew, listPath, navigate, push])

  useEffect(() => {
    if (!gameId || !isNew || !canWrite) return undefined
    let live = true
    get(`/games/${gameId}/cosc-theatres`)
      .then((rows) => {
        if (live) setTheatres(Array.isArray(rows) ? rows : EMPTY_LIST)
      })
      .catch(() => {
        if (live) setTheatres(EMPTY_LIST)
      })
    return () => { live = false }
  }, [canWrite, gameId, isNew])

  useEffect(() => {
    if (isNew) return undefined
    let live = true
    setLoaded(false)
    get(`/cosc-instructions/${id}`)
      .then((row) => {
        if (!live) return
        setTheatreId(row.theatrePlayingNodeId || '')
        setTheatreLabel(row.theatreLabel || row.theatrePlayingNodeId || '')
        setIssueDateTime(toLocalInput(row.issueDateTime))
        setMissionStatement(row.missionStatement || '')
        setCoordInstructions(row.coordInstructions || '')
        setSpecialInstructions(row.specialInstructions || '')
        setRemarks(row.remarks || '')
        setLoaded(true)
      })
      .catch((err) => {
        if (!live) return
        push(err?.message || 'Instruction could not be loaded.', 'error')
        navigate(listPath)
      })
    return () => { live = false }
  }, [id, isNew, listPath, navigate, push])

  const onSave = async (event) => {
    event.preventDefault()
    if (!canWrite) return
    const nextErrors = {}
    if (!gameId && isNew) nextErrors.gameId = requiredError('Game')
    if (isNew && !theatreId) nextErrors.theatreId = requiredError('Theatre')
    setErrors(nextErrors)
    if (hasFormErrors(nextErrors)) {
      setError(FORM_FIX_MESSAGE)
      return
    }
    setBusy(true)
    setError('')
    try {
      const body = {
        issueDateTime: issueDateTime || null,
        missionStatement: missionStatement || null,
        coordInstructions: coordInstructions || null,
        specialInstructions: specialInstructions || null,
        remarks: remarks || null,
      }
      if (isNew) {
        const created = await post(`/games/${gameId}/cosc-instructions`, { ...body, theatrePlayingNodeId: theatreId })
        if (pendingFiles.length) {
          await uploadExerciseFiles(`/cosc-instructions/${created.id}`, pendingFiles)
        }
      } else {
        await put(`/cosc-instructions/${id}`, body)
      }
      push(isNew ? 'COSC instruction created.' : 'COSC instruction saved.', 'success')
      navigate(listPath)
    } catch (err) {
      setError(err?.message || 'The instruction could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  const onDelete = async () => {
    if (isNew || !canWrite) return
    setBusy(true)
    try {
      await del(`/cosc-instructions/${id}`)
      push('COSC instruction deleted.', 'info')
      navigate(listPath)
    } catch (err) {
      push(err?.message || 'The instruction could not be deleted.', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!loaded) return <LoadingState label="Loading instruction" />

  return (
    <ExerciseLayout>
      <Stack component="form" noValidate onSubmit={onSave} spacing={2}>
        <FormErrorSummary errors={errors} message={error} />
        <StickyBack title={formModeTitle('COSC Instruction', isNew)} onClick={() => navigate(listPath)} />
        {isNew ? (
          <SearchSelect
            required
            label="Theatre"
            options={theatres}
            value={theatreId}
            onChange={setTheatreId}
            getOptionLabel={(row) => row.label || row.playingNodeId}
            getOptionValue={(row) => row.playingNodeId}
            noOptionsText="No Theatres Under Your Seat"
            disabled={busy || !canWrite}
            error={Boolean(errors.theatreId)}
            helperText={errors.theatreId}
          />
        ) : (
          <TextField label="Theatre" value={theatreLabel} fullWidth disabled />
        )}
        <TextField
          type="datetime-local"
          label="Issue Date And Time"
          value={issueDateTime}
          onChange={(event) => setIssueDateTime(event.target.value)}
          fullWidth
          disabled={busy || !canWrite}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        {[
          ['Mission Statement', missionStatement, setMissionStatement],
          ['Coordination Instructions', coordInstructions, setCoordInstructions],
          ['Special Instructions', specialInstructions, setSpecialInstructions],
          ['Remarks', remarks, setRemarks],
        ].map(([title, value, onChange]) => (
          <CollapsibleField key={title} title={title} defaultOpen={!canWrite}>
            {canWrite ? (
              <RichTextEditor label="" value={value} onChange={onChange} minHeight={120} />
            ) : (
              <RichTextView value={value} emptyLabel="—" />
            )}
          </CollapsibleField>
        ))}
        {isNew ? (
          <ExerciseFileAttachments
            pendingFiles={pendingFiles}
            onPendingFilesChange={setPendingFiles}
            canWrite={canWrite}
            disabled={busy || !canWrite}
          />
        ) : (
          <ExerciseFileAttachments filesBasePath={`/cosc-instructions/${id}`} canWrite={canWrite} disabled={busy || !canWrite} />
        )}
        {canWrite ? (
          <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
            {!isNew ? (
              <IconAction
                label="Delete"
                icon={<DeleteOutlinedIcon fontSize="small" />}
                color="error"
                disabled={busy}
                onClick={onDelete}
              />
            ) : null}
            <IconAction
              type="submit"
              label={busy ? 'Saving' : 'Save'}
              icon={<SaveOutlinedIcon fontSize="small" />}
              variant="contained"
              disabled={busy}
            />
          </Stack>
        ) : null}
      </Stack>
    </ExerciseLayout>
  )
}

export function TheatreInstructionsPage() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const gameId = session?.activeGame?.id || ''
  const [items, setItems] = useState(null)

  useEffect(() => {
    if (!gameId) {
      setItems(EMPTY_LIST)
      return undefined
    }
    let live = true
    setItems(null)
    get(`/games/${gameId}/theatre-instructions`)
      .then((rows) => {
        if (live) setItems(Array.isArray(rows) ? rows : EMPTY_LIST)
      })
      .catch((error) => {
        if (!live) return
        setItems(EMPTY_LIST)
        push(error?.message || 'Theatre instructions could not be loaded.', 'error')
      })
    return () => { live = false }
  }, [gameId, push])

  return (
    <ExerciseLayout
      actions={
        gameId ? (
          <CreateAction
            label="Create Theatre Instruction"
            onClick={() => navigate(`/exercise/theatre-instructions/new?gameId=${gameId}`)}
          />
        ) : null
      }
    >
      {!gameId ? (
        <EmptyState title="No active game" />
      ) : items == null ? (
        <LoadingState label="Loading theatre instructions" />
      ) : !items.length ? (
        <EmptyState title="No theatre instructions yet" />
      ) : (
        <List disablePadding sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}>
          {items.map((item, index) => (
            <Box key={item.id}>
              {index > 0 ? <Divider /> : null}
              <ListItemButton
                onClick={() => navigate(`/exercise/theatre-instructions/${item.id}?gameId=${gameId}`)}
                sx={{ py: 1.25, px: 2 }}
              >
                <ListItemText
                  primary={
                    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                        {item.theatreLabel || item.theatrePlayingNodeId}
                      </Typography>
                      {item.issueDateTime ? (
                        <Typography variant="caption" color="text.secondary">
                          {formatDateTime(item.issueDateTime)}
                        </Typography>
                      ) : null}
                      {sortAlpha(item.addressees || [], (row) => row.label || row.playingNodeId).map((row) => (
                        <Chip key={row.playingNodeId || row.label} size="small" label={row.label || row.playingNodeId} />
                      ))}
                    </Stack>
                  }
                  secondary={richTextPlain(item.missionStatement, 100) || 'No mission statement yet.'}
                />
              </ListItemButton>
            </Box>
          ))}
        </List>
      )}
    </ExerciseLayout>
  )
}

export function TheatreInstructionsEditorPage() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const isNew = !id || id === 'new'
  const gameId = searchParams.get('gameId') || session?.activeGame?.id || ''
  const listPath = gameId ? `/exercise/theatre-instructions?gameId=${gameId}` : '/exercise/theatre-instructions'

  const [theatres, setTheatres] = useState(EMPTY_LIST)
  const [addresseeOptions, setAddresseeOptions] = useState(EMPTY_LIST)
  const [theatreId, setTheatreId] = useState('')
  const [theatreLabel, setTheatreLabel] = useState('')
  const [selectedAddressees, setSelectedAddressees] = useState([])
  const [issueDateTime, setIssueDateTime] = useState('')
  const [missionStatement, setMissionStatement] = useState('')
  const [coordInstructions, setCoordInstructions] = useState('')
  const [specialInstructions, setSpecialInstructions] = useState('')
  const [remarks, setRemarks] = useState('')
  const [pendingFiles, setPendingFiles] = useState([])
  const [loaded, setLoaded] = useState(isNew)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (!gameId || !isNew) return undefined
    let live = true
    get(`/games/${gameId}/theatre-theatres`)
      .then((rows) => {
        if (live) setTheatres(Array.isArray(rows) ? rows : EMPTY_LIST)
      })
      .catch(() => {
        if (live) setTheatres(EMPTY_LIST)
      })
    return () => { live = false }
  }, [gameId, isNew])

  useEffect(() => {
    if (!gameId || !theatreId || !isNew) {
      if (isNew) setAddresseeOptions(EMPTY_LIST)
      return undefined
    }
    let live = true
    get(`/games/${gameId}/theatre-addressees`, { theatrePlayingNodeId: theatreId })
      .then((rows) => {
        if (!live) return
        setAddresseeOptions(Array.isArray(rows) ? rows : EMPTY_LIST)
      })
      .catch(() => {
        if (live) setAddresseeOptions(EMPTY_LIST)
      })
    return () => { live = false }
  }, [gameId, isNew, theatreId])

  useEffect(() => {
    if (isNew) return undefined
    let live = true
    setLoaded(false)
    get(`/theatre-instructions/${id}`)
      .then((row) => {
        if (!live) return
        setTheatreId(row.theatrePlayingNodeId || '')
        setTheatreLabel(row.theatreLabel || row.theatrePlayingNodeId || '')
        setSelectedAddressees(
          Array.isArray(row.addressees)
            ? row.addressees.map((item) => ({
                playingNodeId: item.playingNodeId,
                label: item.label || item.playingNodeId,
              }))
            : [],
        )
        setIssueDateTime(toLocalInput(row.issueDateTime))
        setMissionStatement(row.missionStatement || '')
        setCoordInstructions(row.coordInstructions || '')
        setSpecialInstructions(row.specialInstructions || '')
        setRemarks(row.remarks || '')
        setLoaded(true)
        if (row.gameId && row.theatrePlayingNodeId) {
          get(`/games/${row.gameId}/theatre-addressees`, { theatrePlayingNodeId: row.theatrePlayingNodeId })
            .then((rows) => {
              if (live) setAddresseeOptions(Array.isArray(rows) ? rows : EMPTY_LIST)
            })
            .catch(() => {
              if (live) setAddresseeOptions(EMPTY_LIST)
            })
        }
      })
      .catch((err) => {
        if (!live) return
        push(err?.message || 'Instruction could not be loaded.', 'error')
        navigate(listPath)
      })
    return () => { live = false }
  }, [id, isNew, listPath, navigate, push])

  const onTheatreChange = (nextId) => {
    setTheatreId(nextId)
    setSelectedAddressees([])
  }

  const onSave = async (event) => {
    event.preventDefault()
    const nextErrors = {}
    if (!gameId && isNew) nextErrors.gameId = requiredError('Game')
    if (isNew && !theatreId) nextErrors.theatreId = requiredError('Theatre')
    if (!selectedAddressees.length) nextErrors.addressees = requiredError('Addressed To')
    setErrors(nextErrors)
    if (hasFormErrors(nextErrors)) {
      setError(FORM_FIX_MESSAGE)
      return
    }
    setBusy(true)
    setError('')
    try {
      const body = {
        addresseePlayingNodeIds: selectedAddressees.map((row) => row.playingNodeId),
        issueDateTime: issueDateTime || null,
        missionStatement: missionStatement || null,
        coordInstructions: coordInstructions || null,
        specialInstructions: specialInstructions || null,
        remarks: remarks || null,
      }
      if (isNew) {
        const created = await post(`/games/${gameId}/theatre-instructions`, {
          ...body,
          theatrePlayingNodeId: theatreId,
        })
        if (pendingFiles.length) {
          await uploadExerciseFiles(`/theatre-instructions/${created.id}`, pendingFiles)
        }
      } else {
        await put(`/theatre-instructions/${id}`, body)
      }
      push(isNew ? 'Theatre instruction created.' : 'Theatre instruction saved.', 'success')
      navigate(listPath)
    } catch (err) {
      setError(err?.message || 'The instruction could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  const onDelete = async () => {
    if (isNew) return
    setBusy(true)
    try {
      await del(`/theatre-instructions/${id}`)
      push('Theatre instruction deleted.', 'info')
      navigate(listPath)
    } catch (err) {
      push(err?.message || 'The instruction could not be deleted.', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!loaded) return <LoadingState label="Loading instruction" />

  return (
    <ExerciseLayout>
      <Stack component="form" noValidate onSubmit={onSave} spacing={2}>
        <FormErrorSummary errors={errors} message={error} />
        <StickyBack title={formModeTitle('Theatre Instruction', isNew)} onClick={() => navigate(listPath)} />
        {isNew ? (
          <SearchSelect
            required
            label="Theatre"
            options={theatres}
            value={theatreId}
            onChange={onTheatreChange}
            getOptionLabel={(row) => row.label || row.playingNodeId}
            getOptionValue={(row) => row.playingNodeId}
            noOptionsText="No Theatres Under Your Seat"
            disabled={busy}
            error={Boolean(errors.theatreId)}
            helperText={errors.theatreId}
          />
        ) : (
          <TextField label="Theatre" value={theatreLabel} fullWidth disabled />
        )}
        <Autocomplete
          multiple
          options={addresseeOptions}
          value={selectedAddressees}
          onChange={(_, value) => setSelectedAddressees(value)}
          getOptionLabel={(row) => row.label || row.playingNodeId || ''}
          isOptionEqualToValue={(option, value) => option.playingNodeId === value.playingNodeId}
          disabled={busy || (isNew && !theatreId)}
          renderInput={(params) => (
            <TextField
              {...params}
              required
              label="Addressed To"
              error={Boolean(errors.addressees)}
              helperText={errors.addressees || 'Direct Children Of The Theatre (GOC, AOC, FOC, Naval Air, And Others).'}
            />
          )}
        />
        <TextField
          type="datetime-local"
          label="Issue Date And Time"
          value={issueDateTime}
          onChange={(event) => setIssueDateTime(event.target.value)}
          fullWidth
          disabled={busy}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        {[
          ['Mission Statement', missionStatement, setMissionStatement],
          ['Coordination Instructions', coordInstructions, setCoordInstructions],
          ['Special Instructions', specialInstructions, setSpecialInstructions],
          ['Remarks', remarks, setRemarks],
        ].map(([title, value, onChange]) => (
          <CollapsibleField key={title} title={title} defaultOpen={false}>
            <RichTextEditor label="" value={value} onChange={onChange} minHeight={120} />
          </CollapsibleField>
        ))}
        {isNew ? (
          <ExerciseFileAttachments
            pendingFiles={pendingFiles}
            onPendingFilesChange={setPendingFiles}
            canWrite
            disabled={busy}
          />
        ) : (
          <ExerciseFileAttachments filesBasePath={`/theatre-instructions/${id}`} canWrite disabled={busy} />
        )}
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
          {!isNew ? (
            <IconAction
              label="Delete"
              icon={<DeleteOutlinedIcon fontSize="small" />}
              color="error"
              disabled={busy}
              onClick={onDelete}
            />
          ) : null}
          <IconAction
            type="submit"
            label={busy ? 'Saving' : 'Save'}
            icon={<SaveOutlinedIcon fontSize="small" />}
            variant="contained"
            disabled={busy}
          />
        </Stack>
      </Stack>
    </ExerciseLayout>
  )
}
