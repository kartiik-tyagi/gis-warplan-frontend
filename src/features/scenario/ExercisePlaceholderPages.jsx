import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import AttachFileIcon from '@mui/icons-material/AttachFile'
import CloseIcon from '@mui/icons-material/Close'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import { FunctionalityCodes, hasFunctionality } from '../../shared/auth/functionalityCodes'
import { del, get, post, postForm, put } from '../../shared/api/http'
import { formatDateTime } from '../../shared/lib/formatDateTime'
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
import { ExerciseLayout } from './ExerciseLayout'
import { ExerciseFileAttachments, EXERCISE_FILE_ACCEPT } from './ExerciseFileAttachments'

const ACCEPT = '.txt,.doc,.docx,.pdf,.jpg,.jpeg,.png,.gif,.webp'

function toLocalInput(value) {
  if (!value) return ''
  const text = String(value)
  if (text.length >= 16) return text.slice(0, 16)
  return text
}

function AttachmentBox({
  fileName,
  canWrite,
  busy,
  fileInputRef,
  onPick,
  onClear,
  onBrowse,
}) {
  return (
    <Box
      sx={{
        p: 1.5,
        border: 1,
        borderColor: 'divider',
        borderRadius: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 1.5,
        flexWrap: 'wrap',
      }}
    >
      <input ref={fileInputRef} type="file" accept={ACCEPT} hidden onChange={onPick} />
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0, flex: 1 }}>
        <AttachFileIcon fontSize="small" color="action" />
        <Typography variant="body2" noWrap color={fileName ? 'text.primary' : 'text.secondary'}>
          {fileName || 'No file attached'}
        </Typography>
      </Stack>
      {canWrite ? (
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
          {fileName ? (
            <IconAction
              label="Remove file"
              icon={<CloseIcon fontSize="small" />}
              disabled={busy}
              onClick={onClear}
            />
          ) : null}
          <Button
            size="small"
            variant="outlined"
            startIcon={<UploadFileOutlinedIcon fontSize="small" />}
            disabled={busy}
            onClick={onBrowse}
            sx={{ textTransform: 'none' }}
          >
            {fileName ? 'Change File' : 'Attach File'}
          </Button>
        </Stack>
      ) : null}
    </Box>
  )
}

export function RmExecutiveDirectivesPage() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canWrite = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_RM_DIRECTIVES)
  const [searchParams, setSearchParams] = useSearchParams()
  const scenarioId = searchParams.get('scenarioId') || session?.activeScenarioId || ''
  const [scenarios, setScenarios] = useState(null)
  const [items, setItems] = useState(null)

  useEffect(() => {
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
  }, [push, scenarioId, setSearchParams])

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
          {canWrite && scenarioId ? (
            <CreateAction
              label="New Directive"
              onClick={() => navigate(`/exercise/rm-executive-directives/new?scenarioId=${scenarioId}`)}
            />
          ) : null}
        </Stack>
      }
    >
      {!scenarioId ? (
        <EmptyState title="Choose a scenario" message="Pick a scenario to list its RM Executive Directives." />
      ) : items == null ? (
        <LoadingState label="Loading directives" />
      ) : !items.length ? (
        <EmptyState
          title="No RM Executive Directives yet"
          message="Create a directive to capture the Side, Date and Time, directive text, and supporting attachment."
        />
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
  const isNew = !id || id === 'new'
  const scenarioId = searchParams.get('scenarioId') || ''
  const listPath = scenarioId
    ? `/exercise/rm-executive-directives?scenarioId=${scenarioId}`
    : '/exercise/rm-executive-directives'

  const [sides, setSides] = useState([])
  const [sideId, setSideId] = useState('')
  const [dateTime, setDateTime] = useState('')
  const [directive, setDirective] = useState('')
  const [fileName, setFileName] = useState('')
  const [pendingFile, setPendingFile] = useState(null)
  const [loaded, setLoaded] = useState(isNew)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileInputRef = useRef(null)

  useEffect(() => {
    let live = true
    get('/sides')
      .then((rows) => {
        if (live && Array.isArray(rows)) setSides(rows.filter((side) => side.kind === 'side'))
      })
      .catch(() => {})
    return () => { live = false }
  }, [])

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
        setFileName(row.attachedFile || '')
        setLoaded(true)
      })
      .catch((err) => {
        if (!live) return
        push(err?.message || 'Directive could not be loaded.', 'error')
        navigate(listPath)
      })
    return () => { live = false }
  }, [id, isNew, listPath, navigate, push])

  const onFileChange = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setPendingFile(file)
    setFileName(file.name)
  }

  const clearFile = async () => {
    if (isNew || !fileName) {
      setPendingFile(null)
      setFileName('')
      return
    }
    if (pendingFile) {
      setPendingFile(null)
      setFileName('')
      return
    }
    setBusy(true)
    try {
      await del(`/directives/${id}/attachment`)
      setFileName('')
      push('Attachment removed.', 'info')
    } catch (err) {
      push(err?.message || 'Attachment could not be removed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const onSave = async (event) => {
    event.preventDefault()
    if (!canWrite) return
    if (!scenarioId && isNew) {
      setError('Choose a scenario from the list first.')
      return
    }
    if (!sideId) {
      setError('Please select a side.')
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
      if (pendingFile) {
        const formData = new FormData()
        formData.append('file', pendingFile)
        await postForm(`/directives/${savedId}/files`, formData)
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
      <Stack component="form" onSubmit={onSave} spacing={2}>
        {error ? <Alert severity="error">{error}</Alert> : null}
        {!canWrite ? <Alert severity="info">You can view this directive. Saving needs Manage RM executive directives.</Alert> : null}

        <Box sx={{ position: 'sticky', top: 0, zIndex: 2, py: 0.5, bgcolor: 'background.paper' }}>
          <IconAction
            label="Back"
            icon={<ArrowBackIcon fontSize="small" />}
            onClick={() => navigate(listPath)}
          />
        </Box>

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
          noOptionsText="No sides available"
          disabled={!canWrite || busy}
        />

        <TextField
          type="datetime-local"
          label="Date and Time"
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
              placeholder="Enter the RM Executive Directive…"
              minHeight={140}
            />
          ) : (
            <RichTextView html={directive} empty="No directive details entered yet." />
          )}
        </CollapsibleField>

        {isNew ? (
          <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1.5 }}>
            <input ref={fileInputRef} type="file" accept={EXERCISE_FILE_ACCEPT} hidden onChange={onFileChange} />
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography variant="body2" color={pendingFile ? 'text.primary' : 'text.secondary'}>
                {pendingFile?.name || 'Optional file on save'}
              </Typography>
              {canWrite ? (
                <Button size="small" variant="outlined" onClick={() => fileInputRef.current?.click()} disabled={busy}>
                  Choose file
                </Button>
              ) : null}
            </Stack>
          </Box>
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
  const [searchParams, setSearchParams] = useSearchParams()
  const scenarioId = searchParams.get('scenarioId') || session?.activeScenarioId || ''
  const gameId = searchParams.get('gameId') || session?.activeGame?.id || ''
  const [scenarios, setScenarios] = useState(null)
  const [games, setGames] = useState(EMPTY_LIST)
  const [items, setItems] = useState(null)

  useEffect(() => {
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
  }, [push, scenarioId, setSearchParams])

  useEffect(() => {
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
  }, [gameId, scenarioId, setSearchParams])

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
          {canWrite && gameId ? (
            <CreateAction
              label="New Aim"
              onClick={() => navigate(`/exercise/national-terrain/new?scenarioId=${scenarioId}&gameId=${gameId}`)}
            />
          ) : null}
        </Stack>
      }
    >
      {!gameId ? (
        <EmptyState title="Choose a game" message="Pick a scenario and a game to list National and Military Aims." />
      ) : items == null ? (
        <LoadingState label="Loading aims" />
      ) : !items.length ? (
        <EmptyState
          title="No National and Military Aims yet"
          message="Create an entry to capture the Side, National Aim, Military Aim, and supporting document."
        />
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
  const [sideId, setSideId] = useState('')
  const [nationalAim, setNationalAim] = useState('')
  const [militaryAim, setMilitaryAim] = useState('')
  const [fileName, setFileName] = useState('')
  const [pendingFile, setPendingFile] = useState(null)
  const [loaded, setLoaded] = useState(isNew)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileInputRef = useRef(null)

  useEffect(() => {
    let live = true
    get('/sides')
      .then((rows) => {
        if (live && Array.isArray(rows)) setSides(rows.filter((side) => side.kind === 'side'))
      })
      .catch(() => {})
    return () => { live = false }
  }, [])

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
        setFileName(row.attachedFile || '')
        setLoaded(true)
      })
      .catch((err) => {
        if (!live) return
        push(err?.message || 'Aim could not be loaded.', 'error')
        navigate(listPath)
      })
    return () => { live = false }
  }, [id, isNew, listPath, navigate, push])

  const onFileChange = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setPendingFile(file)
    setFileName(file.name)
  }

  const clearFile = async () => {
    if (isNew || !fileName) {
      setPendingFile(null)
      setFileName('')
      return
    }
    if (pendingFile) {
      setPendingFile(null)
      setFileName('')
      return
    }
    setBusy(true)
    try {
      await del(`/aims/${id}/attachment`)
      setFileName('')
      push('Attachment removed.', 'info')
    } catch (err) {
      push(err?.message || 'Attachment could not be removed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const onSave = async (event) => {
    event.preventDefault()
    if (!canWrite) return
    if (!gameId && isNew) {
      setError('Choose a game from the list first.')
      return
    }
    if (!sideId) {
      setError('Please select a side.')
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
      if (pendingFile) {
        const formData = new FormData()
        formData.append('file', pendingFile)
        await postForm(`/aims/${savedId}/files`, formData)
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
      <Stack component="form" onSubmit={onSave} spacing={2}>
        {error ? <Alert severity="error">{error}</Alert> : null}
        {!canWrite ? <Alert severity="info">You can view this aim. Saving needs Manage national and military aim.</Alert> : null}

        <Box sx={{ position: 'sticky', top: 0, zIndex: 2, py: 0.5, bgcolor: 'background.paper' }}>
          <IconAction
            label="Back"
            icon={<ArrowBackIcon fontSize="small" />}
            onClick={() => navigate(listPath)}
          />
        </Box>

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
          noOptionsText="No sides available"
          disabled={!canWrite || busy}
        />

        <CollapsibleField title="National Aim" defaultOpen={false}>
          {canWrite ? (
            <RichTextEditor
              label=""
              value={nationalAim}
              onChange={setNationalAim}
              placeholder="Enter the National Aim…"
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
              placeholder="Enter the Military Aim…"
              minHeight={130}
            />
          ) : (
            <RichTextView html={militaryAim} empty="No military aim entered yet." />
          )}
        </CollapsibleField>

        {isNew ? (
          <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1.5 }}>
            <input ref={fileInputRef} type="file" accept={EXERCISE_FILE_ACCEPT} hidden onChange={onFileChange} />
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography variant="body2" color={pendingFile ? 'text.primary' : 'text.secondary'}>
                {pendingFile?.name || 'Optional file on save'}
              </Typography>
              {canWrite ? (
                <Button size="small" variant="outlined" onClick={() => fileInputRef.current?.click()} disabled={busy}>
                  Choose file
                </Button>
              ) : null}
            </Stack>
          </Box>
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
        gameId ? (
          <CreateAction
            label="New Instruction"
            onClick={() => navigate(`/exercise/cosc-instructions/new?gameId=${gameId}`)}
          />
        ) : null
      }
    >
      {!gameId ? (
        <EmptyState title="No active game" message="Activate a game to manage COSC instructions for its theatres." />
      ) : items == null ? (
        <LoadingState label="Loading COSC instructions" />
      ) : !items.length ? (
        <EmptyState title="No COSC instructions yet" message="Create an instruction for a theatre under your marked ORBAT seat." />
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
  const isNew = !id || id === 'new'
  const gameId = searchParams.get('gameId') || ''
  const listPath = gameId ? `/exercise/cosc-instructions?gameId=${gameId}` : '/exercise/cosc-instructions'

  const [theatres, setTheatres] = useState(EMPTY_LIST)
  const [theatreId, setTheatreId] = useState('')
  const [theatreLabel, setTheatreLabel] = useState('')
  const [issueDateTime, setIssueDateTime] = useState('')
  const [missionStatement, setMissionStatement] = useState('')
  const [coordInstructions, setCoordInstructions] = useState('')
  const [specialInstructions, setSpecialInstructions] = useState('')
  const [remarks, setRemarks] = useState('')
  const [loaded, setLoaded] = useState(isNew)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!gameId || !isNew) return undefined
    let live = true
    get(`/games/${gameId}/cosc-theatres`)
      .then((rows) => {
        if (live) setTheatres(Array.isArray(rows) ? rows : EMPTY_LIST)
      })
      .catch(() => {
        if (live) setTheatres(EMPTY_LIST)
      })
    return () => { live = false }
  }, [gameId, isNew])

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
    if (!gameId && isNew) {
      setError('An active game is required.')
      return
    }
    if (isNew && !theatreId) {
      setError('Select a theatre.')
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
        await post(`/games/${gameId}/cosc-instructions`, { ...body, theatrePlayingNodeId: theatreId })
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
    if (isNew) return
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
      <Stack component="form" onSubmit={onSave} spacing={2}>
        {error ? <Alert severity="error">{error}</Alert> : null}
        <Box sx={{ position: 'sticky', top: 0, zIndex: 2, py: 0.5, bgcolor: 'background.paper' }}>
          <IconAction label="Back" icon={<ArrowBackIcon fontSize="small" />} onClick={() => navigate(listPath)} />
        </Box>
        {isNew ? (
          <SearchSelect
            required
            label="Theatre"
            options={theatres}
            value={theatreId}
            onChange={setTheatreId}
            getOptionLabel={(row) => row.label || row.playingNodeId}
            getOptionValue={(row) => row.playingNodeId}
            noOptionsText="No theatres under your seat"
            disabled={busy}
          />
        ) : (
          <TextField label="Theatre" value={theatreLabel} fullWidth disabled />
        )}
        <TextField
          type="datetime-local"
          label="Issue date and time"
          value={issueDateTime}
          onChange={(event) => setIssueDateTime(event.target.value)}
          fullWidth
          disabled={busy}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        {[
          ['Mission statement', missionStatement, setMissionStatement],
          ['Coordination instructions', coordInstructions, setCoordInstructions],
          ['Special instructions', specialInstructions, setSpecialInstructions],
          ['Remarks', remarks, setRemarks],
        ].map(([title, value, onChange]) => (
          <CollapsibleField key={title} title={title} defaultOpen={false}>
            <RichTextEditor label="" value={value} onChange={onChange} minHeight={120} />
          </CollapsibleField>
        ))}
        {!isNew ? (
          <ExerciseFileAttachments filesBasePath={`/cosc-instructions/${id}`} canWrite disabled={busy} />
        ) : null}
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
