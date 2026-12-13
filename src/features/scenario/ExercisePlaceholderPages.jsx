import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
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
import { create } from 'zustand'
import { get } from '../../shared/api/http'
import { formatDateTime } from '../../shared/lib/formatDateTime'
import { CollapsibleField } from '../../shared/ui/CollapsibleField'
import { CreateAction } from '../../shared/ui/CreateAction'
import { EmptyState } from '../../shared/ui/EmptyState'
import { IconAction } from '../../shared/ui/IconAction'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { RichTextEditor } from '../../shared/ui/richtext/RichTextEditor'
import { richTextPlain } from '../../shared/ui/richtext/RichTextView'
import { useToastStore } from '../feedback/useToastStore'
import { ExerciseLayout } from './ExerciseLayout'

/** UI-only in-memory store for RM Executive Directives. */
const useDirectivesStore = create((set) => ({
  items: [],
  save: (entry) =>
    set((state) => {
      if (entry.id) {
        return { items: state.items.map((row) => (row.id === entry.id ? { ...row, ...entry } : row)) }
      }
      const created = { ...entry, id: `dir-${Date.now()}` }
      return { items: [created, ...state.items] }
    }),
  remove: (id) =>
    set((state) => ({
      items: state.items.filter((row) => row.id !== id),
    })),
}))

/** UI-only in-memory store for National and Military Aim entries. */
const useAimStore = create((set) => ({
  items: [],
  save: (entry) =>
    set((state) => {
      if (entry.id) {
        return { items: state.items.map((row) => (row.id === entry.id ? { ...row, ...entry } : row)) }
      }
      const created = { ...entry, id: `aim-${Date.now()}` }
      return { items: [created, ...state.items] }
    }),
  remove: (id) =>
    set((state) => ({
      items: state.items.filter((row) => row.id !== id),
    })),
}))

export function RmExecutiveDirectivesPage() {
  const navigate = useNavigate()
  const items = useDirectivesStore((state) => state.items)

  return (
    <ExerciseLayout
      actions={
        <CreateAction
          label="New Directive"
          onClick={() => navigate('/exercise/rm-executive-directives/new')}
        />
      }
    >
      {!items.length ? (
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
                onClick={() => navigate(`/exercise/rm-executive-directives/${item.id}`)}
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
                      {item.fileName ? (
                        <Chip
                          size="small"
                          icon={<AttachFileIcon fontSize="small" />}
                          label={item.fileName}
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
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const items = useDirectivesStore((state) => state.items)
  const saveDirective = useDirectivesStore((state) => state.save)
  const removeDirective = useDirectivesStore((state) => state.remove)

  const isNew = !id || id === 'new'
  const existing = isNew ? null : items.find((row) => row.id === id) || null

  const [sides, setSides] = useState([])
  const [sideId, setSideId] = useState(existing?.sideId || '')
  const [dateTime, setDateTime] = useState(existing?.dateTime || '')
  const [directive, setDirective] = useState(existing?.directive || '')
  const [fileName, setFileName] = useState(existing?.fileName || '')
  const [error, setError] = useState('')
  const fileInputRef = useRef(null)

  useEffect(() => {
    let live = true
    get('/sides')
      .then((rows) => {
        if (live && Array.isArray(rows)) setSides(rows)
      })
      .catch(() => {})
    return () => { live = false }
  }, [])

  const onFileChange = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setFileName(file.name)
  }

  const onSave = (event) => {
    event.preventDefault()
    if (!sideId) {
      setError('Please select a side.')
      return
    }
    const chosenSide = sides.find((s) => String(s.id) === String(sideId))
    saveDirective({
      id: isNew ? undefined : id,
      sideId: String(sideId),
      sideName: chosenSide?.name || existing?.sideName || String(sideId),
      dateTime,
      directive,
      fileName,
    })
    push(isNew ? 'RM Executive Directive created.' : 'RM Executive Directive updated.', 'success')
    navigate('/exercise/rm-executive-directives')
  }

  const onDelete = () => {
    if (isNew) return
    removeDirective(id)
    push('RM Executive Directive deleted.', 'info')
    navigate('/exercise/rm-executive-directives')
  }

  return (
    <ExerciseLayout>
      <Stack component="form" onSubmit={onSave} spacing={2}>
        {error ? <Alert severity="error">{error}</Alert> : null}

        <Box sx={{ position: 'sticky', top: 0, zIndex: 2, py: 0.5, bgcolor: 'background.paper' }}>
          <IconAction
            label="Back"
            icon={<ArrowBackIcon fontSize="small" />}
            onClick={() => navigate('/exercise/rm-executive-directives')}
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
        />

        <TextField
          type="datetime-local"
          label="Date and Time"
          value={dateTime}
          onChange={(event) => setDateTime(event.target.value)}
          fullWidth
          slotProps={{
            inputLabel: { shrink: true },
            htmlInput: { placeholder: '' },
          }}
        />

        <CollapsibleField title="RM Executive Directive" defaultOpen={false}>
          <RichTextEditor
            label=""
            value={directive}
            onChange={setDirective}
            placeholder="Enter the RM Executive Directive…"
            minHeight={140}
          />
        </CollapsibleField>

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
          <input ref={fileInputRef} type="file" hidden onChange={onFileChange} />
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0, flex: 1 }}>
            <AttachFileIcon fontSize="small" color="action" />
            <Typography variant="body2" noWrap color={fileName ? 'text.primary' : 'text.secondary'}>
              {fileName || 'No file attached'}
            </Typography>
          </Stack>
          <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
            {fileName ? (
              <IconAction
                label="Remove file"
                icon={<CloseIcon fontSize="small" />}
                onClick={() => setFileName('')}
              />
            ) : null}
            <Button
              size="small"
              variant="outlined"
              startIcon={<UploadFileOutlinedIcon fontSize="small" />}
              onClick={() => fileInputRef.current?.click()}
              sx={{ textTransform: 'none' }}
            >
              {fileName ? 'Change File' : 'Attach File'}
            </Button>
          </Stack>
        </Box>

        <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
          {!isNew ? (
            <IconAction
              label="Delete"
              icon={<DeleteOutlinedIcon fontSize="small" />}
              color="error"
              onClick={onDelete}
            />
          ) : null}
          <IconAction
            type="submit"
            label="Save"
            icon={<SaveOutlinedIcon fontSize="small" />}
            variant="contained"
          />
        </Stack>
      </Stack>
    </ExerciseLayout>
  )
}

export function NationalTerrainPage() {
  const navigate = useNavigate()
  const items = useAimStore((state) => state.items)

  return (
    <ExerciseLayout
      actions={
        <CreateAction
          label="New Aim"
          onClick={() => navigate('/exercise/national-terrain/new')}
        />
      }
    >
      {!items.length ? (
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
                onClick={() => navigate(`/exercise/national-terrain/${item.id}`)}
                sx={{ py: 1.25, px: 2 }}
              >
                <ListItemText
                  primary={
                    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                        {item.sideName || 'Unassigned Side'}
                      </Typography>
                      {item.fileName ? (
                        <Chip
                          size="small"
                          icon={<AttachFileIcon fontSize="small" />}
                          label={item.fileName}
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
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const items = useAimStore((state) => state.items)
  const saveAim = useAimStore((state) => state.save)
  const removeAim = useAimStore((state) => state.remove)

  const isNew = !id || id === 'new'
  const existing = isNew ? null : items.find((row) => row.id === id) || null

  const [sides, setSides] = useState([])
  const [sideId, setSideId] = useState(existing?.sideId || '')
  const [nationalAim, setNationalAim] = useState(existing?.nationalAim || '')
  const [militaryAim, setMilitaryAim] = useState(existing?.militaryAim || '')
  const [fileName, setFileName] = useState(existing?.fileName || '')
  const [error, setError] = useState('')
  const fileInputRef = useRef(null)

  useEffect(() => {
    let live = true
    get('/sides')
      .then((rows) => {
        if (live && Array.isArray(rows)) setSides(rows)
      })
      .catch(() => {})
    return () => { live = false }
  }, [])

  const onFileChange = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setFileName(file.name)
  }

  const onSave = (event) => {
    event.preventDefault()
    if (!sideId) {
      setError('Please select a side.')
      return
    }
    const chosenSide = sides.find((s) => String(s.id) === String(sideId))
    saveAim({
      id: isNew ? undefined : id,
      sideId: String(sideId),
      sideName: chosenSide?.name || existing?.sideName || String(sideId),
      nationalAim,
      militaryAim,
      fileName,
    })
    push(isNew ? 'National and Military Aim created.' : 'National and Military Aim updated.', 'success')
    navigate('/exercise/national-terrain')
  }

  const onDelete = () => {
    if (isNew) return
    removeAim(id)
    push('National and Military Aim deleted.', 'info')
    navigate('/exercise/national-terrain')
  }

  return (
    <ExerciseLayout>
      <Stack component="form" onSubmit={onSave} spacing={2}>
        {error ? <Alert severity="error">{error}</Alert> : null}

        <Box sx={{ position: 'sticky', top: 0, zIndex: 2, py: 0.5, bgcolor: 'background.paper' }}>
          <IconAction
            label="Back"
            icon={<ArrowBackIcon fontSize="small" />}
            onClick={() => navigate('/exercise/national-terrain')}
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
        />

        <CollapsibleField title="National Aim" defaultOpen={false}>
          <RichTextEditor
            label=""
            value={nationalAim}
            onChange={setNationalAim}
            placeholder="Enter the National Aim…"
            minHeight={130}
          />
        </CollapsibleField>

        <CollapsibleField title="Military Aim" defaultOpen={false}>
          <RichTextEditor
            label=""
            value={militaryAim}
            onChange={setMilitaryAim}
            placeholder="Enter the Military Aim…"
            minHeight={130}
          />
        </CollapsibleField>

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
          <input ref={fileInputRef} type="file" hidden onChange={onFileChange} />
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0, flex: 1 }}>
            <AttachFileIcon fontSize="small" color="action" />
            <Typography variant="body2" noWrap color={fileName ? 'text.primary' : 'text.secondary'}>
              {fileName || 'No file selected'}
            </Typography>
          </Stack>
          <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
            {fileName ? (
              <IconAction
                label="Remove file"
                icon={<CloseIcon fontSize="small" />}
                onClick={() => setFileName('')}
              />
            ) : null}
            <Button
              size="small"
              variant="outlined"
              startIcon={<UploadFileOutlinedIcon fontSize="small" />}
              onClick={() => fileInputRef.current?.click()}
              sx={{ textTransform: 'none' }}
            >
              {fileName ? 'Change File' : 'Upload File'}
            </Button>
          </Stack>
        </Box>

        <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
          {!isNew ? (
            <IconAction
              label="Delete"
              icon={<DeleteOutlinedIcon fontSize="small" />}
              color="error"
              onClick={onDelete}
            />
          ) : null}
          <IconAction
            type="submit"
            label="Save"
            icon={<SaveOutlinedIcon fontSize="small" />}
            variant="contained"
          />
        </Stack>
      </Stack>
    </ExerciseLayout>
  )
}
