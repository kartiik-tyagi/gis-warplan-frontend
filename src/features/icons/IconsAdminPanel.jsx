import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import DrawOutlinedIcon from '@mui/icons-material/DrawOutlined'
import GestureIcon from '@mui/icons-material/Gesture'
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import {
  deleteAsset,
  getAssetSettings,
  listAssets,
  replaceApplicationPicture,
  setAssetLabel,
  updateAssetSettings,
  uploadAssets,
} from '../../shared/api/assets'
import { get } from '../../shared/api/http'
import { FunctionalityCodes, hasFunctionality } from '../../shared/auth/functionalityCodes'
import { isSvgPath } from '../../shared/icons/svgDocument'
import { sortAlpha } from '../../shared/lib/alphaSort'
import { logger } from '../../shared/lib/logger'
import { IconAction } from '../../shared/ui/IconAction'
import { LoadingState } from '../../shared/ui/LoadingState'
import { IconPreview, forgetIconPreview, invalidateIconLabels } from '../../shared/ui/IconPicker'
import { useToastStore } from '../feedback/useToastStore'
import { useSessionStore } from '../session/useSessionStore'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { IconStudio } from './IconStudio'

const KINDS = [
  { id: 'icon', label: 'Symbols', accept: '.svg,.png' },
  { id: 'image', label: 'Images', accept: '.png,.jpg,.jpeg,.gif,.webp' },
  { id: 'document', label: 'Files', accept: '.txt,.doc,.docx,.pdf' },
  { id: 'other', label: 'Others', accept: '' },
]

const SLOTS = [
  { id: 'logo', label: 'Logo', accept: '.svg,.png' },
  { id: 'favicon', label: 'Favicon', accept: '.svg,.png' },
  { id: 'login-background', label: 'Login picture', accept: '.svg,.png,.jpg,.jpeg,.webp' },
]

function folderKey(shared, sideId, kind) {
  return `${shared ? 'shared' : sideId}:${kind}`
}

export function IconsAdminPanel() {
  const push = useToastStore((state) => state.push)
  const canManage = useSessionStore((state) => hasFunctionality(state.session?.functionalities, FunctionalityCodes.MANAGE_ICONS))
  const session = useSessionStore((state) => state.session)
  const roles = session?.me?.roleCodes || []
  const boundSideId = !roles.includes('ADMINISTRATOR')
    ? (session?.me?.administeredSideId || session?.me?.homeSideId || null)
    : null
  const [settings, setSettings] = useState(null)
  const [pathDraft, setPathDraft] = useState('')
  const [limits, setLimits] = useState({ iconMaxBytes: '', imageMaxBytes: '', documentMaxBytes: '' })
  const [sides, setSides] = useState([])
  const [selected, setSelected] = useState({ shared: true, sideId: null, kind: 'icon', application: false })
  const [rows, setRows] = useState([])
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState(null)
  const [labelDraft, setLabelDraft] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [studio, setStudio] = useState(null)
  const [busy, setBusy] = useState(false)
  const [bulkResult, setBulkResult] = useState(null)
  const uploadRef = useRef(null)
  const replaceRefs = useRef({})

  const destination = useMemo(() => (
    selected.shared ? { shared: true } : { sideId: selected.sideId }
  ), [selected])

  const currentKind = KINDS.find((item) => item.id === selected.kind) || KINDS[0]

  const loadSettings = useCallback(async () => {
    const next = await getAssetSettings()
    setSettings(next)
    setPathDraft(next?.path || '')
    setLimits({
      iconMaxBytes: String(next?.iconMaxBytes ?? ''),
      imageMaxBytes: String(next?.imageMaxBytes ?? ''),
      documentMaxBytes: String(next?.documentMaxBytes ?? ''),
    })
    return next
  }, [])

  const loadSides = useCallback(async () => {
    const list = await get('/sides').catch(() => [])
    const rows = sortAlpha((Array.isArray(list) ? list : []).filter((side) => side.kind === 'side'), (side) => side.name)
    setSides(boundSideId ? rows.filter((side) => String(side.id) === String(boundSideId)) : rows)
  }, [boundSideId])

  const loadRows = useCallback(async (folder, refresh = false) => {
    if (folder.application) {
      setRows([])
      return
    }
    const list = await listAssets(folder.kind, {
      shared: folder.shared ? true : undefined,
      sideId: folder.shared ? undefined : folder.sideId,
      q: undefined,
      refresh: refresh ? true : undefined,
    })
    setRows(Array.isArray(list) ? list : [])
  }, [])

  const load = useCallback(async (refresh = false) => {
    setError('')
    setLoading(true)
    try {
      await loadSettings()
      await loadSides()
      await loadRows(selected, refresh)
    } catch (failure) {
      const text = failure?.message || 'The assets could not be loaded.'
      setError(text)
      logger.warn('assets.load_failed', { message: text })
    } finally {
      setLoading(false)
    }
  }, [loadRows, loadSettings, loadSides, selected])

  useEffect(() => {
    if (!boundSideId) return
    setSelected((current) => (
      current.shared || String(current.sideId) !== String(boundSideId)
        ? { shared: false, sideId: boundSideId, kind: current.kind || 'icon', application: false }
        : current
    ))
  }, [boundSideId])

  useEffect(() => {
    load(true)
  }, [load])

  useEffect(() => {
    setLabelDraft(chosen?.label || '')
  }, [chosen])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((row) => `${row.label || ''} ${row.name || ''} ${row.path || ''}`.toLowerCase().includes(q))
  }, [query, rows])

  async function saveSettings() {
    const iconMaxBytes = Number(limits.iconMaxBytes)
    const imageMaxBytes = Number(limits.imageMaxBytes)
    const documentMaxBytes = Number(limits.documentMaxBytes)
    if (!pathDraft.trim() || !iconMaxBytes || !imageMaxBytes || !documentMaxBytes) {
      setError('The folder and all three size limits are required.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await updateAssetSettings({ path: pathDraft.trim(), iconMaxBytes, imageMaxBytes, documentMaxBytes })
      push('Asset settings saved.', 'success')
      await load(true)
    } catch (failure) {
      const text = failure?.message || 'The asset settings could not be saved.'
      setError(text)
      push(text, 'error')
    } finally {
      setBusy(false)
    }
  }

  async function onUpload(fileList) {
    const files = Array.from(fileList || []).filter(Boolean)
    if (!files.length) return
    setBusy(true)
    setError('')
    setBulkResult(null)
    try {
      const result = await uploadAssets(files, selected.kind, destination)
      invalidateIconLabels()
      const stored = Array.isArray(result?.stored) ? result.stored : (result?.id ? [result] : [])
      const failed = Array.isArray(result?.failed) ? result.failed : []
      setBulkResult({ stored, failed })
      if (failed.length && stored.length) push(`${stored.length} stored, ${failed.length} could not be stored.`, 'warning')
      else if (failed.length) push(failed[0]?.message || 'The files could not be stored.', 'error')
      else push(stored.length === 1 ? 'File stored.' : `${stored.length} files stored.`, 'success')
      await loadRows(selected, true)
    } catch (failure) {
      const text = failure?.message || 'The file could not be stored.'
      setError(text)
      push(text, 'error')
    } finally {
      setBusy(false)
    }
  }

  async function onReplaceSlot(slot, file) {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      await replaceApplicationPicture(slot, file)
      push('Picture updated.', 'success')
    } catch (failure) {
      const text = failure?.message || 'The picture could not be stored.'
      setError(text)
      push(text, 'error')
    } finally {
      setBusy(false)
    }
  }

  async function saveLabel() {
    if (!chosen?.id || !labelDraft.trim()) {
      setError('A label is required.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await setAssetLabel(chosen.id, labelDraft.trim())
      invalidateIconLabels()
      if (chosen.path) forgetIconPreview(chosen.path)
      push('Label saved.', 'success')
      await loadRows(selected)
    } catch (failure) {
      const text = failure?.message || 'The label could not be saved.'
      setError(text)
      push(text, 'error')
    } finally {
      setBusy(false)
    }
  }

  async function remove(row) {
    setBusy(true)
    setError('')
    try {
      await deleteAsset(row.id)
      if (row.path) forgetIconPreview(row.path)
      invalidateIconLabels()
      setChosen(null)
      push('File removed.', 'success')
      await loadRows(selected)
    } catch (failure) {
      const text = failure?.message || 'The file could not be removed.'
      setError(text)
      push(text, 'error')
    } finally {
      setBusy(false)
    }
  }

  function chooseFolder(next) {
    setSelected(next)
    setChosen(null)
    setBulkResult(null)
    setQuery('')
  }

  if (loading && !settings) return <LoadingState label="Loading assets" />

  return (
    <Stack spacing={2}>
      <Box sx={{ p: 2, border: 1, borderColor: 'divider', borderRadius: 2 }}>
        <Stack spacing={1.5}>
          <TextField label="Base folder" value={pathDraft} onChange={(event) => setPathDraft(event.target.value)} disabled={!canManage || busy} fullWidth />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <TextField label="Symbol limit (bytes)" value={limits.iconMaxBytes} onChange={(event) => setLimits((current) => ({ ...current, iconMaxBytes: event.target.value }))} disabled={!canManage || busy} fullWidth />
            <TextField label="Image limit (bytes)" value={limits.imageMaxBytes} onChange={(event) => setLimits((current) => ({ ...current, imageMaxBytes: event.target.value }))} disabled={!canManage || busy} fullWidth />
            <TextField label="File limit (bytes)" value={limits.documentMaxBytes} onChange={(event) => setLimits((current) => ({ ...current, documentMaxBytes: event.target.value }))} disabled={!canManage || busy} fullWidth />
          </Stack>
          {canManage ? (
            <IconAction label="Save settings" icon={<SaveOutlinedIcon fontSize="small" />} onClick={saveSettings} disabled={busy} variant="contained" />
          ) : null}
        </Stack>
      </Box>
      {error ? <Alert severity="error">{error}</Alert> : null}
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: 'stretch' }}>
        <Box sx={{ width: { xs: '100%', md: 260 }, border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'auto', maxHeight: 640 }}>
          {boundSideId ? null : (
            <FolderGroup
              title="Shared"
              shared
              selected={selected}
              onChoose={chooseFolder}
            />
          )}
          {sides.map((side) => (
            <FolderGroup
              key={side.id}
              title={side.name}
              sideId={side.id}
              selected={selected}
              onChoose={chooseFolder}
            />
          ))}
        </Box>
        <Stack spacing={1.5} sx={{ flex: 1, minWidth: 0 }}>
          {selected.application ? (
            <Stack spacing={1.5}>
              {SLOTS.map((slot) => (
                <Stack key={slot.id} spacing={0.5}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <Typography sx={{ width: 140 }}>{slot.label}</Typography>
                    {canManage ? (
                      <>
                        <IconAction
                          label="Replace"
                          icon={<UploadFileOutlinedIcon fontSize="small" />}
                          disabled={busy}
                          onClick={() => replaceRefs.current[slot.id]?.click()}
                        />
                        <input
                          ref={(node) => { replaceRefs.current[slot.id] = node }}
                          hidden
                          type="file"
                          accept={slot.accept}
                          onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; onReplaceSlot(slot.id, file) }}
                        />
                      </>
                    ) : null}
                  </Stack>
                </Stack>
              ))}
            </Stack>
          ) : (
            <>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                <TextField
                  size="small"
                  fullWidth
                  placeholder="Search by name, label, or path"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <IconAction label="Refresh" icon={<RefreshOutlinedIcon fontSize="small" />} onClick={() => load(true)} disabled={busy} />
              </Stack>
              {canManage ? (
                <Stack direction="row" spacing={1}>
                  <IconAction
                    label="Upload"
                    icon={<UploadFileOutlinedIcon fontSize="small" />}
                    disabled={busy}
                    onClick={() => uploadRef.current?.click()}
                  />
                  <input
                    ref={uploadRef}
                    hidden
                    type="file"
                    multiple
                    accept={currentKind.accept || undefined}
                    onChange={(event) => { const files = event.target.files; event.target.value = ''; onUpload(files) }}
                  />
                  {selected.kind === 'icon' ? (
                    <IconAction
                      label="Draw symbol"
                      icon={<GestureIcon fontSize="small" />}
                      onClick={() => setStudio({ mode: 'create' })}
                      variant="contained"
                    />
                  ) : null}
                </Stack>
              ) : null}
              {bulkResult?.failed?.length ? (
                <Alert severity="warning">
                  {bulkResult.failed.map((item) => `${item.name}: ${item.message}`).join(' ')}
                </Alert>
              ) : null}
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 1 }}>
                {visible.map((row) => (
                  <Button key={row.id} variant={chosen?.id === row.id ? 'contained' : 'outlined'} onClick={() => setChosen(row)} sx={{ flexDirection: 'column', minHeight: 96, textTransform: 'none' }}>
                    {selected.kind === 'icon' || selected.kind === 'image' ? <IconPreview path={row.path} size={36} alt={row.label || row.name} /> : null}
                    <Typography variant="caption" noWrap sx={{ maxWidth: '100%' }}>{row.label || row.name}</Typography>
                  </Button>
                ))}
              </Box>
              {!visible.length ? <Typography variant="body2" color="text.secondary">Nothing stored in this folder.</Typography> : null}
              {chosen ? (
                <Stack spacing={1} sx={{ p: 2, border: 1, borderColor: 'divider', borderRadius: 2 }}>
                  <Typography variant="caption" color="text.secondary">{chosen.path}</Typography>
                  <TextField label="Label" value={labelDraft} onChange={(event) => setLabelDraft(event.target.value)} disabled={!canManage || busy} fullWidth />
                  {canManage ? (
                    <Stack direction="row" spacing={1}>
                      <IconAction label="Save label" icon={<SaveOutlinedIcon fontSize="small" />} disabled={busy || !labelDraft.trim()} onClick={saveLabel} variant="contained" />
                      <IconAction label="Remove" icon={<DeleteOutlinedIcon fontSize="small" />} color="error" disabled={busy} onClick={() => remove(chosen)} />
                      {selected.kind === 'icon' && isSvgPath(chosen.path) ? (
                        <IconAction
                          label="Revise as new"
                          icon={<DrawOutlinedIcon fontSize="small" />}
                          onClick={() => setStudio({ mode: 'revise', path: chosen.path, label: chosen.label || '' })}
                        />
                      ) : null}
                    </Stack>
                  ) : null}
                </Stack>
              ) : null}
            </>
          )}
        </Stack>
      </Stack>
      <IconStudio
        open={Boolean(studio)}
        mode={studio?.mode || 'create'}
        path={studio?.path || ''}
        initialLabel={studio?.label || ''}
        shared={selected.shared}
        sideId={selected.sideId}
        onClose={() => setStudio(null)}
        onSaved={async () => { setStudio(null); await loadRows(selected, true) }}
      />
    </Stack>
  )
}

function FolderGroup({ title, shared = false, sideId = null, selected, onChoose }) {
  return (
    <Box>
      <Typography variant="caption" sx={{ px: 1.5, pt: 1.25, display: 'block', fontWeight: 700 }}>{title}</Typography>
      <List dense disablePadding>
        {KINDS.map((kind) => {
          const active = !selected.application && selected.kind === kind.id && Boolean(selected.shared) === Boolean(shared) && String(selected.sideId || '') === String(sideId || '')
          return (
            <ListItemButton
              key={folderKey(shared, sideId, kind.id)}
              selected={active}
              onClick={() => onChoose({ shared, sideId, kind: kind.id, application: false })}
            >
              <ListItemText primary={kind.label} />
            </ListItemButton>
          )
        })}
        {shared ? (
          <ListItemButton selected={selected.application} onClick={() => onChoose({ shared: true, sideId: null, kind: 'icon', application: true })}>
            <ListItemText primary="Application" />
          </ListItemButton>
        ) : null}
      </List>
    </Box>
  )
}

export function IconsPage() {
  return (
    <ExerciseLayout>
      <IconsAdminPanel />
    </ExerciseLayout>
  )
}

export default IconsAdminPanel
