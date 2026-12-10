import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Menu,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import { CollapsibleField } from '../../shared/ui/CollapsibleField'
import { CreateAction } from '../../shared/ui/CreateAction'
import { EntityCard } from '../../shared/ui/EntityCard'
import { IconAction } from '../../shared/ui/IconAction'
import { LocationFields } from '../../shared/map/LocationFields'
import { roundCoordinate } from '../../shared/map/useLocationPick'
import { del, get, post, put } from '../../shared/api/http'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { logger } from '../../shared/lib/logger'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { LoadingState } from '../../shared/ui/LoadingState'
import { useToastStore } from '../feedback/useToastStore'
import { useSessionStore } from '../session/useSessionStore'
import { ExerciseLayout } from '../scenario/ExerciseLayout'

const EMPTY_SERVER = { code: '', name: '', wmsUrl: '', wfsUrl: '', restUrl: '', workspaceDefault: '', restUsername: '', restPassword: '', enabled: true, defaultServer: false }
const EMPTY_LAYER = {
  gisServerId: '', code: '', label: '', wmsLayers: '', format: 'image/png', transparent: true, baseLayer: false,
  sortOrder: 0, defaultVisible: false, defaultOpacity: 1, minZoom: '', maxZoom: '', cqlFilter: '', attribution: '', active: true,
  footprintEnabled: false, footprintMinZoom: '', footprintMaxZoom: '', footprintIcon: '',
  west: '', south: '', east: '', north: '',
}
const EMPTY_VIEW = {
  centerLon: 0, centerLat: 0, zoom: 2, minZoom: 0, maxZoom: 19, defaultGisServerId: '',
  dataCrs: 'EPSG:4326', viewCrs: 'EPSG:3857', elevationLayerId: '', elevationAttribute: '', elevationPositiveUp: true,
}

const SERVER_TEXT = [['code', 'Code'], ['name', 'Name'], ['wmsUrl', 'WMS URL'], ['wfsUrl', 'WFS URL'], ['restUrl', 'REST URL'], ['workspaceDefault', 'Default workspace'], ['restUsername', 'REST username'], ['restPassword', 'REST password']]
const LAYER_TEXT = [['code', 'Code'], ['label', 'Label'], ['wmsLayers', 'WMS layers'], ['format', 'Format'], ['cqlFilter', 'CQL filter'], ['attribution', 'Attribution']]
const LAYER_NUMBER = [['sortOrder', 'Sort order'], ['defaultOpacity', 'Default opacity (0-1)'], ['minZoom', 'Min zoom'], ['maxZoom', 'Max zoom']]
const LAYER_FLAGS = [['transparent', 'Transparent'], ['baseLayer', 'Base layer'], ['defaultVisible', 'Visible by default'], ['active', 'Active']]
const VIEW_NUMBER = [['centerLat', 'Latitude'], ['centerLon', 'Longitude'], ['zoom', 'Zoom'], ['minZoom', 'Min Zoom'], ['maxZoom', 'Max Zoom']]
const VIEW_ZOOM = [['zoom', 'Zoom'], ['minZoom', 'Min Zoom'], ['maxZoom', 'Max Zoom']]

const toNumber = (value) => (value === '' || value === null || value === undefined || Number.isNaN(Number(value)) ? null : Number(value))
const orEmpty = (record, fallback) => {
  const next = { ...fallback }
  Object.keys(fallback).forEach((key) => {
    if (record?.[key] !== undefined && record?.[key] !== null) next[key] = record[key]
  })
  return next
}

function Field({ name, label, form, errors, onChange, helperText, ...rest }) {
  return (
    <TextField
      size="small"
      fullWidth
      label={label}
      value={form[name] ?? ''}
      onChange={(event) => onChange(name, event.target.value)}
      error={Boolean(errors[name])}
      helperText={errors[name] || helperText || undefined}
      {...rest}
    />
  )
}

function Flag({ name, label, form, onChange }) {
  return (
    <FormControlLabel
      label={<Typography variant="body2">{label}</Typography>}
      control={<Switch size="small" checked={Boolean(form[name])} onChange={(event) => onChange(name, event.target.checked)} />}
      sx={{ mr: 2, ml: 0 }}
    />
  )
}

function SectionLabel({ children }) {
  return (
    <Typography
      variant="overline"
      color="text.secondary"
      sx={{ letterSpacing: '0.1em', display: 'block', mb: 1, mt: 0.5 }}
    >
      {children}
    </Typography>
  )
}

/** Nest layers under MapLayerGroup membership (same model as Map Filters). */
function layersByCatalogGroup(layers, catalogGroups) {
  const byId = new Map((layers || []).map((layer) => [layer.id, layer]))
  const claimed = new Set()
  const sections = []
  for (const group of [...(catalogGroups || [])].sort(
    (left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0) || String(left.label || left.code).localeCompare(String(right.label || right.code)),
  )) {
    const rows = []
    for (const member of group.members || []) {
      const layer = byId.get(member.mapLayerId)
      if (!layer) continue
      claimed.add(layer.id)
      rows.push({ ...layer, memberSort: member.sortOrder })
    }
    rows.sort((left, right) => (left.memberSort ?? left.sortOrder ?? 0) - (right.memberSort ?? right.sortOrder ?? 0) || String(left.label || left.code).localeCompare(String(right.label || right.code)))
    sections.push({
      key: `group-${group.id}`,
      groupId: group.id,
      title: group.label || group.code,
      rows,
    })
  }
  const unassigned = (layers || []).filter((layer) => !claimed.has(layer.id))
  if (unassigned.length) {
    unassigned.sort((left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0) || String(left.label || left.code).localeCompare(String(right.label || right.code)))
    sections.push({
      key: 'unassigned',
      groupId: null,
      title: 'Not in a group',
      hint: 'Assign these to a group so they appear in Map Filters.',
      rows: unassigned,
    })
  }
  return sections
}

function useRecordList(path, label) {
  const push = useToastStore((state) => state.push)
  const [items, setItems] = useState(null)

  const load = useCallback(async () => {
    try {
      setItems((await get(path)) || EMPTY_LIST)
    } catch (error) {
      setItems(EMPTY_LIST)
      push(error?.message || `The ${label} could not be loaded.`, 'error')
    }
  }, [path, label, push])

  useEffect(() => {
    load()
  }, [load])

  return { items, load }
}

function ServerList() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const refreshSession = useSessionStore((state) => state.refresh)
  const { items, load } = useRecordList('/map/servers', 'servers')
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)

  const confirmDelete = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      await del(`/map/servers/${deleting.id}`)
      push('Server deleted.', 'success')
      setDeleting(null)
      await load()
      await refreshSession().catch(() => {})
    } catch (error) {
      push(error?.message || 'The server could not be deleted.', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!items) return <LoadingState label="Loading servers" />

  return (
    <Stack spacing={1.25}>
      {!items.length ? (
        <Box sx={{ py: 6, px: 3, textAlign: 'center', border: 1, borderColor: 'divider', borderStyle: 'dashed', borderRadius: 2 }}>
          <Typography variant="h6" sx={{ mb: 2 }}>No Servers Yet</Typography>
          <CreateAction label="New Server" onClick={() => navigate('/map/servers/new')} />
        </Box>
      ) : (
        <Stack spacing={0.75}>
          {items.map((item) => (
            <EntityCard
              key={item.id}
              title={item.name || item.code}
              chip={item.defaultServer ? 'Default' : item.enabled === false ? 'Off' : undefined}
              actions={
                <>
                  <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => navigate(`/map/servers/${item.id}`)} />
                  <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} color="error" disabled={busy} onClick={() => setDeleting(item)} />
                </>
              }
            />
          ))}
        </Stack>
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete This Server?"
        message={deleting ? `“${deleting.name || deleting.code}” will be removed.` : ''}
        confirmLabel="Delete"
        busy={busy}
        onClose={() => { if (!busy) setDeleting(null) }}
        onConfirm={confirmDelete}
      />
    </Stack>
  )
}

function ServerFields({ form, errors, change }) {
  return (
    <>
      <SectionLabel>Identity</SectionLabel>
      <Stack spacing={1.5}>
        {SERVER_TEXT.slice(0, 2).map(([name, label]) => (
          <Field key={name} name={name} label={label} form={form} errors={errors} onChange={change} />
        ))}
      </Stack>
      <SectionLabel>Endpoints</SectionLabel>
      <Stack spacing={1.5}>
        {SERVER_TEXT.slice(2, 6).map(([name, label]) => (
          <Field key={name} name={name} label={label} form={form} errors={errors} onChange={change} />
        ))}
      </Stack>
      <SectionLabel>GeoServer REST</SectionLabel>
      <Stack spacing={1.5}>
        <Field name="restUsername" label="REST username" form={form} errors={errors} onChange={change} />
        <Field
          name="restPassword"
          label="REST password"
          form={form}
          errors={errors}
          onChange={change}
          type="password"
          helperText={form.restConfigured ? 'Leave blank to keep.' : undefined}
        />
      </Stack>
      <SectionLabel>Options</SectionLabel>
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        <Flag name="enabled" label="Enabled" form={form} onChange={change} />
        <Flag name="defaultServer" label="Default Server" form={form} onChange={change} />
      </Stack>
    </>
  )
}

function ServerEditor() {
  const { id } = useParams()
  const isNew = id === 'new' || !id
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const refreshSession = useSessionStore((state) => state.refresh)
  const [form, setForm] = useState(EMPTY_SERVER)
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(isNew)
  const [missing, setMissing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (isNew) return undefined
    let live = true
    get('/map/servers')
      .then((rows) => {
        if (!live) return
        const found = (rows || []).find((row) => String(row.id) === String(id))
        if (!found) setMissing(true)
        else setForm({ ...orEmpty(found, EMPTY_SERVER), restPassword: '' })
        setReady(true)
      })
      .catch((error) => {
        if (!live) return
        setMessage(error?.message || 'The server could not be opened.')
        setReady(true)
      })
    return () => { live = false }
  }, [id, isNew])

  const change = (name, value) => setForm((current) => ({ ...current, [name]: value }))

  const save = async () => {
    setBusy(true)
    setErrors({})
    setMessage('')
    try {
      const body = {
        ...form,
        code: form.code.trim(),
        name: form.name.trim(),
        enabled: Boolean(form.enabled),
        defaultServer: Boolean(form.defaultServer),
        restUsername: form.restUsername || null,
        restPassword: form.restPassword || null,
      }
      delete body.restConfigured
      if (isNew) await post('/map/servers', body)
      else await put(`/map/servers/${id}`, body)
      logger.info(isNew ? 'map.admin.created' : 'map.admin.updated', { path: '/map/servers', id })
      push('Server saved.', 'success')
      await refreshSession().catch(() => {})
      navigate('/map/servers', { replace: true })
    } catch (error) {
      setErrors(error?.fieldErrors || {})
      setMessage(error?.message || 'The server could not be saved.')
      push(error?.message || 'The server could not be saved.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const testConnection = async () => {
    if (isNew) {
      push('Save the server before testing the connection.', 'warning')
      return
    }
    setBusy(true)
    try {
      const result = await post(`/map/servers/${id}/test-connection`)
      push(result?.message || (result?.ok ? 'Connected.' : 'Connection failed.'), result?.ok ? 'success' : 'error')
    } catch (error) {
      push(error?.message || 'Connection test failed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await del(`/map/servers/${id}`)
      push('Server deleted.', 'success')
      await refreshSession().catch(() => {})
      navigate('/map/servers', { replace: true })
    } catch (error) {
      push(error?.message || 'The server could not be deleted.', 'error')
      setConfirmDelete(false)
    } finally {
      setBusy(false)
    }
  }

  if (!ready) return <LoadingState label="Opening server" />
  if (missing) {
    return (
      <Stack spacing={2}>
        <Typography variant="body2" color="text.secondary">This server is no longer available.</Typography>
        <IconAction label="Back" icon={<ArrowBackIcon fontSize="small" />} onClick={() => navigate('/map/servers')} />
      </Stack>
    )
  }

  return (
    <Stack spacing={2}>
      {message ? <Alert severity="error">{message}</Alert> : null}
      <Box sx={{ position: 'sticky', top: 0, zIndex: 2, py: 0.5, bgcolor: 'background.paper' }}>
        <IconAction label="Back" icon={<ArrowBackIcon fontSize="small" />} onClick={() => navigate('/map/servers')} disabled={busy} />
      </Box>
      <ServerFields form={form} errors={errors} change={change} />
      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
        <IconAction label={busy ? 'Saving…' : isNew ? 'Create Server' : 'Save Server'} icon={<SaveOutlinedIcon fontSize="small" />} onClick={save} disabled={busy || !form.code.trim() || !form.name.trim()} variant="contained" />
        {!isNew ? <IconAction label="Test REST" icon={<SaveOutlinedIcon fontSize="small" />} disabled={busy} onClick={testConnection} /> : null}
        {!isNew ? <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} color="error" disabled={busy} onClick={() => setConfirmDelete(true)} /> : null}
      </Stack>
      <ConfirmDialog open={confirmDelete} title="Delete This Server?" message="Delete this server? This cannot be undone." confirmLabel="Delete" busy={busy} onClose={() => { if (!busy) setConfirmDelete(false) }} onConfirm={remove} />
    </Stack>
  )
}

const BULK_FLAG_FIELDS = [
  ['transparent', 'Transparent'],
  ['baseLayer', 'Base layer'],
  ['defaultVisible', 'Visible by default'],
  ['active', 'Active'],
]

const EMPTY_BULK_EDIT = {
  transparent: '',
  baseLayer: '',
  defaultVisible: '',
  active: '',
  group: '',
  syncToGeoServer: false,
}

function LayerList() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const refreshSession = useSessionStore((state) => state.refresh)
  const { items, load } = useRecordList('/map/layers', 'layers')
  const { items: catalogGroups, load: loadGroups } = useRecordList('/map/layer-groups', 'layer groups')
  const [deleting, setDeleting] = useState(null)
  const [deletingGroup, setDeletingGroup] = useState(null)
  const [selected, setSelected] = useState(() => new Set())
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [bulkEditOpen, setBulkEditOpen] = useState(false)
  const [bulkEdit, setBulkEdit] = useState(EMPTY_BULK_EDIT)
  const [busy, setBusy] = useState(false)
  const sections = useMemo(
    () => (items ? layersByCatalogGroup(items, catalogGroups || EMPTY_LIST) : []),
    [items, catalogGroups],
  )
  const allIds = useMemo(() => (items || []).map((item) => item.id), [items])
  const selectedCount = selected.size
  const allSelected = allIds.length > 0 && selectedCount === allIds.length

  const toggleOne = (id) => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAll = () => {
    setSelected((current) => {
      if (current.size === allIds.length) return new Set()
      return new Set(allIds)
    })
  }

  const clearSelection = () => setSelected(new Set())

  const confirmDelete = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      await del(`/map/layers/${deleting.id}`)
      push('Layer deleted.', 'success')
      setDeleting(null)
      setSelected((current) => {
        const next = new Set(current)
        next.delete(deleting.id)
        return next
      })
      await load()
      await loadGroups()
      await refreshSession().catch(() => {})
    } catch (error) {
      push(error?.message || 'The layer could not be deleted.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const confirmDeleteGroup = async () => {
    if (!deletingGroup) return
    setBusy(true)
    try {
      await del(`/map/layer-groups/${deletingGroup.id}`)
      push('Group deleted.', 'success')
      setDeletingGroup(null)
      await loadGroups()
      await load()
      await refreshSession().catch(() => {})
    } catch (error) {
      push(error?.message || 'The group could not be deleted.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const confirmBulkDelete = async () => {
    if (!selectedCount) return
    setBusy(true)
    try {
      const result = await post('/map/layers/bulk-delete', { ids: [...selected] })
      push(`Deleted ${result.deleted} layer(s).`, 'success')
      setBulkDeleteOpen(false)
      clearSelection()
      await load()
      await loadGroups()
      await refreshSession().catch(() => {})
    } catch (error) {
      push(error?.message || 'Bulk delete failed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const confirmBulkEdit = async () => {
    if (!selectedCount) return
    const groupName = String(bulkEdit.group || '').trim()
    const body = {
      ids: [...selected],
      transparent: bulkEdit.transparent === '' ? null : bulkEdit.transparent === 'true',
      baseLayer: bulkEdit.baseLayer === '' ? null : bulkEdit.baseLayer === 'true',
      defaultVisible: bulkEdit.defaultVisible === '' ? null : bulkEdit.defaultVisible === 'true',
      active: bulkEdit.active === '' ? null : bulkEdit.active === 'true',
      setGroupName: false,
      groupName: null,
    }
    const changing = body.transparent != null || body.baseLayer != null || body.defaultVisible != null
      || body.active != null || Boolean(groupName)
    if (!changing) {
      push('Choose a group or at least one property to change.', 'warning')
      return
    }
    setBusy(true)
    try {
      if (body.transparent != null || body.baseLayer != null || body.defaultVisible != null || body.active != null) {
        const result = await post('/map/layers/bulk-update', body)
        push(`Updated ${result.updated} layer(s).`, 'success')
      }
      if (groupName) {
        const placed = await post('/map/layers/place-in-group', {
          ids: [...selected],
          groupName,
          syncToGeoServer: Boolean(bulkEdit.syncToGeoServer),
        })
        const warning = Array.isArray(placed.warnings) && placed.warnings.length ? ` ${placed.warnings[0]}` : ''
        push(`Put ${placed.placed} layer(s) in “${groupName}”.${warning}`, warning ? 'warning' : 'success')
      }
      setBulkEditOpen(false)
      setBulkEdit(EMPTY_BULK_EDIT)
      clearSelection()
      await load()
      await loadGroups()
      await refreshSession().catch(() => {})
    } catch (error) {
      push(error?.message || 'Bulk update failed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const groupChoices = useMemo(() => {
    const chosen = (items || []).filter((item) => selected.has(item.id))
    const servers = new Set(chosen.map((item) => item.gisServerId))
    const labels = (catalogGroups || [])
      .filter((group) => servers.size === 0 || servers.has(group.gisServerId))
      .map((group) => group.label || group.code)
    return [...new Set(labels.map((label) => String(label)))]
  }, [items, selected, catalogGroups])

  if (!items || !catalogGroups) return <LoadingState label="Loading layers" />

  return (
    <Stack spacing={1.25}>
      {!items.length ? (
        <Box sx={{ py: 6, px: 3, textAlign: 'center', border: 1, borderColor: 'divider', borderStyle: 'dashed', borderRadius: 2 }}>
          <Typography variant="h6" sx={{ mb: 2 }}>No Layers Yet</Typography>
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" justifyContent="center">
            <CreateAction label="New Layer" onClick={() => navigate('/map/layers/new')} />
            <IconAction label="Import" icon={<FileDownloadOutlinedIcon fontSize="small" />} variant="contained" onClick={() => navigate('/map/import')} />
          </Stack>
        </Box>
      ) : (
        <>
          <Stack
            direction="row"
            spacing={1}
            alignItems="center"
            sx={{
              position: 'sticky',
              top: 0,
              zIndex: 3,
              py: 1,
              bgcolor: 'background.paper',
              borderBottom: 1,
              borderColor: 'divider',
              flexWrap: { xs: 'wrap', sm: 'nowrap' },
            }}
          >
            <Stack
              direction="row"
              spacing={1.5}
              alignItems="center"
              sx={{ flexShrink: 0, minHeight: 32 }}
            >
              <FormControlLabel
                sx={{
                  m: 0,
                  height: 32,
                  alignItems: 'center',
                  '& .MuiCheckbox-root': { p: 0.5 },
                  '& .MuiFormControlLabel-label': { lineHeight: '20px', pl: 0.25 },
                }}
                control={<Checkbox size="small" checked={allSelected} indeterminate={selectedCount > 0 && !allSelected} onChange={toggleAll} />}
                label={<Typography variant="body2" component="span" noWrap>Select all</Typography>}
              />
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ whiteSpace: 'nowrap', lineHeight: '20px', display: 'inline-flex', alignItems: 'center', height: 32 }}
              >
                {selectedCount} selected
              </Typography>
            </Stack>
            <Box sx={{ flex: 1, minWidth: 8 }} />
            <IconAction
              label="Edit selected"
              icon={<EditOutlinedIcon fontSize="small" />}
              disabled={!selectedCount || busy}
              onClick={() => { setBulkEdit(EMPTY_BULK_EDIT); setBulkEditOpen(true) }}
            />
            <IconAction
              label="Delete selected"
              icon={<DeleteOutlinedIcon fontSize="small" />}
              color="error"
              disabled={!selectedCount || busy}
              onClick={() => setBulkDeleteOpen(true)}
            />
          </Stack>
          {sections.map((section) => (
            <CollapsibleField
              key={section.key}
              title={`${section.title}${section.rows.length ? ` (${section.rows.length})` : ''}`}
              defaultOpen={section.key === 'unassigned'}
              actions={section.groupId ? (
                <>
                  <IconAction
                    label="Edit group"
                    icon={<EditOutlinedIcon fontSize="small" />}
                    onClick={() => navigate(`/map/layer-groups/${section.groupId}`)}
                  />
                  <IconAction
                    label="Delete group"
                    icon={<DeleteOutlinedIcon fontSize="small" />}
                    color="error"
                    disabled={busy}
                    onClick={() => setDeletingGroup({
                      id: section.groupId,
                      label: section.title,
                    })}
                  />
                </>
              ) : null}
            >
              <Stack spacing={0.75}>
                {section.hint ? (
                  <Typography variant="caption" color="text.secondary" sx={{ px: 0.25, pb: 0.5 }}>
                    {section.hint}
                  </Typography>
                ) : null}
                {!section.rows.length ? (
                  <Typography variant="body2" color="text.secondary" sx={{ px: 0.5, py: 1 }}>
                    No layers in this group yet.
                  </Typography>
                ) : null}
                {section.rows.map((item) => {
                  const checked = selected.has(item.id)
                  return (
                    <EntityCard
                      key={item.id}
                      title={item.label || item.code}
                      selected={checked}
                      leading={
                        <Checkbox
                          size="small"
                          checked={checked}
                          onChange={() => toggleOne(item.id)}
                          onClick={(event) => event.stopPropagation()}
                          inputProps={{ 'aria-label': `Select ${item.label || item.code}` }}
                        />
                      }
                      actions={
                        <>
                          <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => navigate(`/map/layers/${item.id}`)} />
                          <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} color="error" disabled={busy} onClick={() => setDeleting(item)} />
                        </>
                      }
                    />
                  )
                })}
              </Stack>
            </CollapsibleField>
          ))}
        </>
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete This Layer?"
        message={deleting ? `“${deleting.label || deleting.code}” will be removed.` : ''}
        confirmLabel="Delete"
        busy={busy}
        onClose={() => { if (!busy) setDeleting(null) }}
        onConfirm={confirmDelete}
      />
      <ConfirmDialog
        open={Boolean(deletingGroup)}
        title="Delete This Group?"
        message={deletingGroup ? `“${deletingGroup.label}” will be removed. Layers in it are not deleted.` : ''}
        confirmLabel="Delete"
        busy={busy}
        onClose={() => { if (!busy) setDeletingGroup(null) }}
        onConfirm={confirmDeleteGroup}
      />
      <ConfirmDialog
        open={bulkDeleteOpen}
        title={`Delete ${selectedCount} Layer${selectedCount === 1 ? '' : 's'}?`}
        message="Selected layers will be removed."
        confirmLabel="Delete"
        busy={busy}
        onClose={() => { if (!busy) setBulkDeleteOpen(false) }}
        onConfirm={confirmBulkDelete}
      />
      <Dialog open={bulkEditOpen} onClose={() => { if (!busy) setBulkEditOpen(false) }} fullWidth maxWidth="sm">
        <DialogTitle>Edit {selectedCount} selected</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Autocomplete
              freeSolo
              size="small"
              options={groupChoices}
              value={bulkEdit.group}
              onChange={(_, next) => setBulkEdit((current) => ({ ...current, group: typeof next === 'string' ? next : '' }))}
              onInputChange={(_, next, reason) => {
                if (reason === 'input' || reason === 'clear') setBulkEdit((current) => ({ ...current, group: next }))
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Group"
                />
              )}
            />
            <FormControlLabel
              control={(
                <Checkbox
                  size="small"
                  checked={Boolean(bulkEdit.syncToGeoServer)}
                  disabled={!String(bulkEdit.group || '').trim()}
                  onChange={(event) => setBulkEdit((current) => ({ ...current, syncToGeoServer: event.target.checked }))}
                />
              )}
              label="Create this group on GeoServer"
            />
            {BULK_FLAG_FIELDS.map(([name, label]) => (
              <TextField
                key={name}
                select
                size="small"
                label={label}
                value={bulkEdit[name]}
                onChange={(event) => setBulkEdit((current) => ({ ...current, [name]: event.target.value }))}
              >
                <MenuItem value="">—</MenuItem>
                <MenuItem value="true">On</MenuItem>
                <MenuItem value="false">Off</MenuItem>
              </TextField>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setBulkEditOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy} onClick={confirmBulkEdit}>
            {busy ? 'Saving…' : 'Apply'}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  )
}

function LayerFields({ form, errors, change, servers }) {
  const push = useToastStore((state) => state.push)
  return (
    <>
      <SectionLabel>Layer</SectionLabel>
      <Stack spacing={1.5}>
        <SearchSelect
          size="small"
          required
          label="GIS Server"
          options={servers}
          value={form.gisServerId}
          onChange={(id) => change('gisServerId', id)}
          error={Boolean(errors.gisServerId)}
          helperText={errors.gisServerId || undefined}
          getOptionLabel={(server) => server.name || server.code}
          getOptionValue={(server) => server.id}
          fullWidth={false}
          sx={{ width: { xs: '100%', sm: 260 } }}
        />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {LAYER_TEXT.map(([name, label]) => (
            <Field
              key={name}
              name={name}
              label={label}
              form={form}
              errors={errors}
              onChange={change}
              sx={name === 'wmsLayers' || name === 'attribution' || name === 'cqlFilter'
                ? { flex: '1 1 100%', minWidth: '100%' }
                : { flex: { xs: '1 1 100%', sm: '1 1 10rem' }, minWidth: { xs: '100%', sm: '10rem' }, maxWidth: '100%', width: 'auto' }}
            />
          ))}
        </Stack>
      </Stack>
      <SectionLabel>Display</SectionLabel>
      <Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {LAYER_NUMBER.map(([name, label]) => (
          <Field key={name} name={name} label={label} type="number" form={form} errors={errors} onChange={change} sx={{ flex: { xs: '1 1 100%', sm: '1 1 8rem' }, minWidth: { xs: '100%', sm: '8rem' }, maxWidth: '100%', width: 'auto' }} />
        ))}
      </Stack>
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {LAYER_FLAGS.map(([name, label]) => (
          <Flag key={name} name={name} label={label} form={form} onChange={change} />
        ))}
      </Stack>
      <SectionLabel>Footprint</SectionLabel>
      <Flag name="footprintEnabled" label="Show a mark when zoomed out" form={form} onChange={change} />
      <Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
        <Field name="footprintMinZoom" label="Mark from zoom" type="number" form={form} errors={errors} onChange={change} sx={{ flex: { xs: '1 1 100%', sm: '1 1 8rem' } }} />
        <Field name="footprintMaxZoom" label="Mark until zoom" type="number" form={form} errors={errors} onChange={change} sx={{ flex: { xs: '1 1 100%', sm: '1 1 8rem' } }} />
        <Field name="footprintIcon" label="Icon path" form={form} errors={errors} onChange={change} sx={{ flex: '1 1 12rem' }} />
      </Stack>
      <Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {[['west', 'West'], ['south', 'South'], ['east', 'East'], ['north', 'North']].map(([name, label]) => (
          <Field key={name} name={name} label={label} type="number" form={form} errors={errors} onChange={change} sx={{ flex: { xs: '1 1 100%', sm: '1 1 6rem' } }} />
        ))}
      </Stack>
      <Button
        size="small"
        variant="outlined"
        disabled={!form.gisServerId || !form.wmsLayers}
        onClick={async () => {
          try {
            const box = await get('/map/gs/extent', { gisServerId: form.gisServerId, wmsLayers: form.wmsLayers })
            change('west', box.west)
            change('south', box.south)
            change('east', box.east)
            change('north', box.north)
          } catch (error) {
            push(error?.message || 'GeoServer did not return an extent.', 'error')
          }
        }}
      >
        Read extent from GeoServer
      </Button>
    </>
  )
}

function LayerEditor() {
  const { id } = useParams()
  const isNew = id === 'new' || !id
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const refreshSession = useSessionStore((state) => state.refresh)
  const [form, setForm] = useState(EMPTY_LAYER)
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(isNew)
  const [missing, setMissing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [servers, setServers] = useState(EMPTY_LIST)

  useEffect(() => {
    let live = true
    get('/map/servers').then((rows) => live && setServers(rows || EMPTY_LIST)).catch(() => {})
    if (isNew) return () => { live = false }
    get('/map/layers')
      .then((rows) => {
        if (!live) return
        const found = (rows || []).find((row) => String(row.id) === String(id))
        if (!found) setMissing(true)
        else setForm(orEmpty(found, EMPTY_LAYER))
        setReady(true)
      })
      .catch((error) => {
        if (!live) return
        setMessage(error?.message || 'The layer could not be opened.')
        setReady(true)
      })
    return () => { live = false }
  }, [id, isNew])

  const change = (name, value) => setForm((current) => ({ ...current, [name]: value }))

  const save = async () => {
    setBusy(true)
    setErrors({})
    setMessage('')
    try {
      const body = {
        ...form,
        gisServerId: toNumber(form.gisServerId),
        code: form.code.trim(),
        groupName: null,
        sortOrder: toNumber(form.sortOrder) ?? 0,
        defaultOpacity: toNumber(form.defaultOpacity) ?? 1,
        minZoom: toNumber(form.minZoom),
        maxZoom: toNumber(form.maxZoom),
        footprintEnabled: Boolean(form.footprintEnabled),
        footprintMinZoom: toNumber(form.footprintMinZoom),
        footprintMaxZoom: toNumber(form.footprintMaxZoom),
        footprintIcon: form.footprintIcon || null,
        west: toNumber(form.west),
        south: toNumber(form.south),
        east: toNumber(form.east),
        north: toNumber(form.north),
      }
      if (isNew) await post('/map/layers', body)
      else await put(`/map/layers/${id}`, body)
      logger.info(isNew ? 'map.admin.created' : 'map.admin.updated', { path: '/map/layers', id })
      push('Layer saved.', 'success')
      await refreshSession().catch(() => {})
      navigate('/map/layers', { replace: true })
    } catch (error) {
      setErrors(error?.fieldErrors || {})
      setMessage(error?.message || 'The layer could not be saved.')
      push(error?.message || 'The layer could not be saved.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await del(`/map/layers/${id}`)
      push('Layer deleted.', 'success')
      await refreshSession().catch(() => {})
      navigate('/map/layers', { replace: true })
    } catch (error) {
      push(error?.message || 'The layer could not be deleted.', 'error')
      setConfirmDelete(false)
    } finally {
      setBusy(false)
    }
  }

  if (!ready) return <LoadingState label="Opening layer" />
  if (missing) {
    return (
      <Stack spacing={2}>
        <Typography variant="body2" color="text.secondary">This layer is no longer available.</Typography>
        <IconAction label="Back" icon={<ArrowBackIcon fontSize="small" />} onClick={() => navigate('/map/layers')} />
      </Stack>
    )
  }

  return (
    <Stack spacing={2}>
      {message ? <Alert severity="error">{message}</Alert> : null}
      <Box sx={{ position: 'sticky', top: 0, zIndex: 2, py: 0.5, bgcolor: 'background.paper' }}>
        <IconAction label="Back" icon={<ArrowBackIcon fontSize="small" />} onClick={() => navigate('/map/layers')} disabled={busy} />
      </Box>
      <LayerFields form={form} errors={errors} change={change} servers={servers} />
      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
        <IconAction label={busy ? 'Saving…' : isNew ? 'Create Layer' : 'Save Layer'} icon={<SaveOutlinedIcon fontSize="small" />} onClick={save} disabled={busy || !form.code.trim()} variant="contained" />
        {!isNew ? <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} color="error" disabled={busy} onClick={() => setConfirmDelete(true)} /> : null}
      </Stack>
      <ConfirmDialog open={confirmDelete} title="Delete This Layer?" message="Delete this layer? This cannot be undone." confirmLabel="Delete" busy={busy} onClose={() => { if (!busy) setConfirmDelete(false) }} onConfirm={remove} />
    </Stack>
  )
}

function ViewDefaultsTab() {
  const push = useToastStore((state) => state.push)
  const refreshSession = useSessionStore((state) => state.refresh)
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [layers, setLayers] = useState(EMPTY_LIST)
  const [servers, setServers] = useState(EMPTY_LIST)

  useEffect(() => {
    let live = true
    get('/map/servers').then((rows) => live && setServers(rows || EMPTY_LIST)).catch(() => {})
    get('/map/layers').then((rows) => live && setLayers(rows || EMPTY_LIST)).catch(() => {})
    get('/map/view-defaults')
      .then((value) => {
        if (!live) return
        setForm(orEmpty(value, EMPTY_VIEW))
        setMessage('')
      })
      .catch((error) => {
        if (!live) return
        // Fresh install has no saved view — blank form is valid until first save.
        setForm(EMPTY_VIEW)
        if (error?.code !== 'NOT_FOUND') {
          setMessage(error?.message || 'The view defaults could not be loaded.')
          push(error?.message || 'The view defaults could not be loaded.', 'error')
        }
      })
    return () => {
      live = false
    }
  }, [push])

  if (!form) return <LoadingState label="Loading view defaults" />
  const change = (name, value) => setForm((current) => ({ ...current, [name]: value }))

  const save = async () => {
    setBusy(true)
    setErrors({})
    setMessage('')
    try {
      const body = { ...form }
      VIEW_NUMBER.forEach(([name]) => { body[name] = toNumber(form[name]) })
      body.centerLat = roundCoordinate(body.centerLat)
      body.centerLon = roundCoordinate(body.centerLon)
      body.defaultGisServerId = toNumber(form.defaultGisServerId)
      body.elevationLayerId = toNumber(form.elevationLayerId)
      body.elevationPositiveUp = Boolean(form.elevationPositiveUp)
      body.dataCrs = String(form.dataCrs || 'EPSG:4326').trim()
      body.viewCrs = String(form.viewCrs || 'EPSG:3857').trim()
      body.elevationAttribute = String(form.elevationAttribute || '').trim()
      const saved = await put('/map/view-defaults', body)
      if (saved) setForm(orEmpty(saved, EMPTY_VIEW))
      logger.info('map.admin.view-defaults.updated')
      push('View defaults saved.', 'success')
      try {
        await refreshSession()
      } catch {
        /* shell catalogue is best-effort */
      }
    } catch (error) {
      const text = error?.message || 'The view defaults could not be saved.'
      setErrors(error?.fieldErrors || {})
      setMessage(text)
      push(text, 'error')
      logger.warn('map.admin.failed', { path: '/map/view-defaults', message: text })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Stack spacing={1.75}>
      <Stack direction="row" alignItems="baseline" spacing={1} useFlexGap flexWrap="wrap">
        <Typography variant="subtitle1" sx={{ fontWeight: 650, letterSpacing: '-0.01em' }}>
          Home view
        </Typography>
      </Stack>
      {message ? <Alert severity="error">{message}</Alert> : null}
      <Box
        sx={{
          border: 1,
          borderColor: 'divider',
          borderRadius: 1.5,
          overflow: 'hidden',
        }}
      >
        <Box sx={{ px: { xs: 1.5, sm: 2 }, py: 1.75 }}>
          <Stack spacing={1.75}>
            <Box>
              <LocationFields
                latitude={form.centerLat}
                longitude={form.centerLon}
                latitudeError={errors.centerLat}
                longitudeError={errors.centerLon}
                onLatitude={(value) => change('centerLat', value)}
                onLongitude={(value) => change('centerLon', value)}
              />
            </Box>
            <Divider />
            <Box>
              <SectionLabel>Zoom</SectionLabel>
              <Stack direction="row" spacing={1.25} useFlexGap sx={{ flexWrap: 'wrap' }}>
                {VIEW_ZOOM.map(([name, label]) => (
                  <Field
                    key={name}
                    name={name}
                    label={label}
                    type="number"
                    form={form}
                    errors={errors}
                    onChange={change}
                    sx={{ flex: { xs: '1 1 calc(50% - 0.5rem)', sm: '1 1 7.5rem' }, minWidth: { xs: 'calc(50% - 0.5rem)', sm: '7.5rem' }, maxWidth: '100%', width: 'auto' }}
                  />
                ))}
              </Stack>
            </Box>
            <Divider />
            <Box>
              <SectionLabel>Coordinate system</SectionLabel>
              <Stack direction="row" spacing={1.25} useFlexGap sx={{ flexWrap: 'wrap' }}>
                <Field name="dataCrs" label="Data CRS" form={form} errors={errors} onChange={change} sx={{ width: { xs: '100%', sm: 160 } }} />
                <Field name="viewCrs" label="Map CRS" form={form} errors={errors} onChange={change} sx={{ width: { xs: '100%', sm: 160 } }} />
              </Stack>
            </Box>
            <Divider />
            <Box>
              <SectionLabel>Height and depth</SectionLabel>
              <Stack spacing={1.25}>
                <Stack direction="row" spacing={1.25} useFlexGap sx={{ flexWrap: 'wrap' }} alignItems="flex-start">
                  <SearchSelect
                    size="small"
                    label="Elevation layer"
                    clearLabel="None"
                    options={layers}
                    value={form.elevationLayerId}
                    onChange={(id) => change('elevationLayerId', id)}
                    getOptionLabel={(layer) => layer.label || layer.code}
                    getOptionValue={(layer) => layer.id}
                    fullWidth={false}
                    sx={{ width: { xs: '100%', sm: 240 } }}
                  />
                  <Field name="elevationAttribute" label="Elevation property" form={form} errors={errors} onChange={change} sx={{ width: { xs: '100%', sm: 180 } }} />
                </Stack>
                <Flag name="elevationPositiveUp" label="Positive value is land height" form={form} onChange={change} />
              </Stack>
            </Box>
            <Divider />
            <Box>
              <SectionLabel>Default server</SectionLabel>
              <SearchSelect
                size="small"
                label="Default GIS server"
                clearLabel="None"
                options={servers}
                value={form.defaultGisServerId}
                onChange={(id) => change('defaultGisServerId', id)}
                error={Boolean(errors.defaultGisServerId)}
                helperText={errors.defaultGisServerId || undefined}
                getOptionLabel={(server) => server.name || server.code}
                getOptionValue={(server) => server.id}
                fullWidth={false}
                sx={{ width: { xs: '100%', sm: 280 } }}
              />
            </Box>
          </Stack>
        </Box>
        <Box
          sx={{
            px: { xs: 1.5, sm: 2 },
            py: 1.25,
            borderTop: 1,
            borderColor: 'divider',
            bgcolor: 'action.hover',
            display: 'flex',
            justifyContent: { xs: 'stretch', sm: 'flex-end' },
          }}
        >
          <IconAction
            label={busy ? 'Saving…' : 'Save home view'}
            icon={<SaveOutlinedIcon fontSize="small" />}
            disabled={busy}
            onClick={save}
            variant="contained"
          />
        </Box>
      </Box>
    </Stack>
  )
}

export function MapServersPage() {
  const navigate = useNavigate()
  return (
    <ExerciseLayout actions={<CreateAction label="New Server" onClick={() => navigate('/map/servers/new')} />}>
      <Stack spacing={3} sx={{ maxWidth: 920 }}>
        <ServerList />
        <ViewDefaultsTab />
      </Stack>
    </ExerciseLayout>
  )
}

export function MapServerEditorPage() {
  return (
    <ExerciseLayout>
      <ServerEditor />
    </ExerciseLayout>
  )
}

export function MapLayersPage() {
  const navigate = useNavigate()
  const [addMenuEl, setAddMenuEl] = useState(null)
  return (
    <ExerciseLayout
      actions={(
        <>
          <CreateAction label="Add" onClick={(event) => setAddMenuEl(event.currentTarget)} />
          <Menu
            anchorEl={addMenuEl}
            open={Boolean(addMenuEl)}
            onClose={() => setAddMenuEl(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          >
            <MenuItem
              onClick={() => {
                setAddMenuEl(null)
                navigate('/map/layer-groups/new')
              }}
            >
              New Group
            </MenuItem>
            <MenuItem
              onClick={() => {
                setAddMenuEl(null)
                navigate('/map/layers/new')
              }}
            >
              New Layer
            </MenuItem>
          </Menu>
        </>
      )}
    >
      <LayerList />
    </ExerciseLayout>
  )
}

export function MapLayerEditorPage() {
  return (
    <ExerciseLayout>
      <LayerEditor />
    </ExerciseLayout>
  )
}

/** @deprecated Home view lives under Map Servers. Kept for old bookmarks. */
export function MapSettingsPage() {
  return <Navigate to="/map/servers" replace />
}
