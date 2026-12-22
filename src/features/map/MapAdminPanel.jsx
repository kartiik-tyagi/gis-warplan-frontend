import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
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
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import { CollapsibleField } from '../../shared/ui/CollapsibleField'
import { CreateAction } from '../../shared/ui/CreateAction'
import { EntityCard } from '../../shared/ui/EntityCard'
import { IconAction } from '../../shared/ui/IconAction'
import { IconField } from '../../shared/ui/IconPicker'
import { byDrawOrder, canMove, compareDrawOrder, moveRow } from '../../shared/map/drawOrder'
import { LocationFields } from '../../shared/map/LocationFields'
import { roundCoordinate } from '../../shared/map/useLocationPick'
import { del, get, post, put } from '../../shared/api/http'
import { verifyDemLayer } from '../deploy/deployApi'
import { sortAlpha } from '../../shared/lib/alphaSort'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { logger } from '../../shared/lib/logger'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { SideMultiSelect } from '../../shared/ui/SideMultiSelect'
import { FormGrid, FormRow } from '../../shared/ui/FormGrid'
import { LoadingState } from '../../shared/ui/LoadingState'
import { SelectionBar } from '../../shared/ui/SelectionBar'
import { useToastStore } from '../feedback/useToastStore'
import { useSessionStore } from '../session/useSessionStore'
import { formModeTitle, StickyBack } from '../../shared/ui/StickyBack'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { DISPLAY_FLAGS, Field, FieldGrid, Flag, SectionLabel, toNumber } from './MapFormParts'

const EMPTY_SERVER = { code: '', name: '', wmsUrl: '', wmtsUrl: '', wfsUrl: '', restUrl: '', workspaceDefault: '', restUsername: '', restPassword: '', enabled: true, defaultServer: false }
const EMPTY_LAYER = {
  gisServerId: '', code: '', label: '', wmsLayers: '', format: 'image/png', transparent: true, baseLayer: false,
  sortOrder: '', defaultVisible: true, defaultOpacity: 1, minZoom: '', maxZoom: '', cqlFilter: '', viewParams: '', sideIds: '', attribution: '', active: true,
  styleName: '', elevationRaster: '',
  footprintEnabled: false, footprintMinZoom: '', footprintIcon: '', footprintPoints: [],
}
const EMPTY_VIEW = {
  centerLon: 0, centerLat: 0, zoom: 2, minZoom: 0, maxZoom: 19, defaultGisServerId: '',
  dataCrs: 'EPSG:4326', viewCrs: 'EPSG:3857', elevationLayerId: '', elevationAttribute: '', elevationPositiveUp: true,
}

function elevationLayerOption(layer) {
  if (!layer || layer.elevationRaster === false || layer.layerKind === 'vector') return false
  if (layer.elevationRaster === true) return true
  const text = `${layer.wmsLayers || ''} ${layer.label || ''} ${layer.code || ''}`.toLowerCase()
  return text.includes('dem') || text.includes('elevation') || text.includes('dted') || text.includes('height')
}

const SERVER_TEXT = [['code', 'Code'], ['name', 'Name'], ['wmsUrl', 'WMS URL'], ['wmtsUrl', 'WMTS / GWC URL'], ['wfsUrl', 'WFS URL'], ['restUrl', 'REST URL'], ['workspaceDefault', 'Default Workspace'], ['restUsername', 'REST Username'], ['restPassword', 'REST Password']]
const LAYER_TEXT = [['code', 'Code'], ['label', 'Label'], ['wmsLayers', 'WMS Layers'], ['format', 'Format'], ['cqlFilter', 'CQL Filter'], ['viewParams', 'VIEWPARAMS'], ['attribution', 'Attribution']]

function styleChoices(form) {
  const raw = form?.availableStyles
  let names = []
  if (Array.isArray(raw)) names = raw
  else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) names = parsed
    } catch {
      names = []
    }
  }
  const options = names.map((name) => ({ id: String(name), name: String(name) }))
  if (form?.defaultStyle && !options.some((row) => row.id === form.defaultStyle)) {
    options.unshift({ id: form.defaultStyle, name: form.defaultStyle })
  }
  return options
}
const VIEW_NUMBER = [['centerLat', 'Latitude'], ['centerLon', 'Longitude'], ['zoom', 'Zoom'], ['minZoom', 'Min Zoom'], ['maxZoom', 'Max Zoom']]
const VIEW_ZOOM = [['zoom', 'Zoom'], ['minZoom', 'Min Zoom'], ['maxZoom', 'Max Zoom']]

/** Same rules the server applies, checked first so the form can point at the field. */
function layerFormErrors(form) {
  const errors = {}
  const minZoom = toNumber(form.minZoom)
  const maxZoom = toNumber(form.maxZoom)
  const opacity = toNumber(form.defaultOpacity)
  if (!String(form.code || '').trim()) errors.code = 'Code Is Required.'
  if (!String(form.wmsLayers || '').trim()) errors.wmsLayers = 'WMS Layers Is Required.'
  if (!form.gisServerId) errors.gisServerId = 'GIS Server Is Required.'
  if (opacity != null && (opacity < 0 || opacity > 1)) errors.defaultOpacity = 'Enter A Value From 0 To 1.'
  if (minZoom != null && maxZoom != null && minZoom >= maxZoom) errors.maxZoom = `Must Be Higher Than Min Zoom (${minZoom}).`
  if (!form.footprintEnabled) return errors
  if (!Array.isArray(form.footprintPoints) || !form.footprintPoints.length) {
    errors.footprintPoints = 'Read Places From GeoServer, Or Turn The Footprint Off.'
  }
  const from = toNumber(form.footprintMinZoom)
  if (minZoom == null) errors.minZoom = 'Set Min Zoom. The Footprint Shows Below It.'
  else if (from != null && from >= minZoom) errors.footprintMinZoom = `Must Be Lower Than Min Zoom (${minZoom}).`
  return errors
}
const orEmpty = (record, fallback) => {
  const next = { ...fallback }
  Object.keys(fallback).forEach((key) => {
    if (record?.[key] !== undefined && record?.[key] !== null) next[key] = record[key]
  })
  return next
}

const byMemberOrder = (left, right) => compareDrawOrder(left, right, (row) => row.memberSort)

/**
 * Nest layers under MapLayerGroup membership, in the order Map Filters and the map use:
 * top of the list draws on top, groups above layers that are not in a group.
 */
function layersByCatalogGroup(layers, catalogGroups) {
  const byId = new Map((layers || []).map((layer) => [layer.id, layer]))
  const claimed = new Set()
  const sections = []
  for (const group of [...(catalogGroups || [])].sort(byDrawOrder)) {
    const rows = []
    for (const member of group.members || []) {
      const layer = byId.get(member.mapLayerId)
      if (!layer) continue
      claimed.add(layer.id)
      rows.push({ ...layer, memberSort: member.sortOrder })
    }
    rows.sort(byMemberOrder)
    sections.push({
      key: `group-${group.id}`,
      groupId: group.id,
      group,
      title: group.label || group.code,
      rows,
    })
  }
  const unassigned = (layers || []).filter((layer) => !claimed.has(layer.id))
  if (unassigned.length) {
    unassigned.sort(byDrawOrder)
    sections.push({
      key: 'unassigned',
      groupId: null,
      title: 'Not in a group',
      rows: unassigned,
    })
  }
  return sections
}

/**
 * Short state tags so a list row says how the layer behaves without opening it.
 * Inside a group the group decides whether its layers start shown, so the layer's own flag is not tagged.
 */
function StateTags({ item, inGroup = false }) {
  const tags = []
  if (item.baseLayer) tags.push(['Base', 'info'])
  if (item.active === false) tags.push(['Inactive', 'warning'])
  else if (!inGroup && item.defaultVisible === false) tags.push(['Hidden', 'default'])
  if (!tags.length) return null
  return (
    <Stack direction="row" spacing={0.5} sx={{ flexShrink: 1, minWidth: 0, overflow: 'hidden', display: { xs: 'none', sm: 'flex' } }}>
      {tags.map(([label, color]) => (
        <Chip key={label} size="small" variant="outlined" color={color} label={label} sx={{ height: 22, fontSize: '0.72rem' }} />
      ))}
    </Stack>
  )
}

function MoveActions({ label, canUp, canDown, onUp, onDown, disabled }) {
  return (
    <>
      <IconAction label={`Move ${label} up`} icon={<ArrowUpwardIcon fontSize="small" />} disabled={disabled || !canUp} onClick={onUp} />
      <IconAction label={`Move ${label} down`} icon={<ArrowDownwardIcon fontSize="small" />} disabled={disabled || !canDown} onClick={onDown} />
    </>
  )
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
          <CreateAction label="Create Server" onClick={() => navigate('/map/servers/new')} />
        </Box>
      ) : (
        <Stack spacing={0.75}>
          {sortAlpha(items, (item) => item.name || item.code).map((item) => (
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
        <Field name="restUsername" label="REST Username" form={form} errors={errors} onChange={change} />
        <Field
          name="restPassword"
          label="REST Password"
          form={form}
          errors={errors}
          onChange={change}
          type="password"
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

  const change = (name, value) => {
    setForm((current) => ({ ...current, [name]: value }))
    setErrors((current) => (current[name] ? { ...current, [name]: undefined } : current))
  }

  const save = async () => {
    const nextErrors = {}
    if (!form.code.trim()) nextErrors.code = 'Code Is Required.'
    if (!form.name.trim()) nextErrors.name = 'Name Is Required.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) {
      setMessage('Fix The Highlighted Fields Before Saving.')
      return
    }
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
      <StickyBack title={formModeTitle('Server', isNew)} onClick={() => navigate('/map/servers')} disabled={busy} />
      <ServerFields form={form} errors={errors} change={change} />
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        <IconAction label={busy ? 'Saving…' : isNew ? 'Create Server' : 'Save Server'} icon={<SaveOutlinedIcon fontSize="small" />} onClick={save} disabled={busy} variant="contained" />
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
  const [selectedGroups, setSelectedGroups] = useState(() => new Set())
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [bulkEditOpen, setBulkEditOpen] = useState(false)
  const [bulkEdit, setBulkEdit] = useState(EMPTY_BULK_EDIT)
  const [busy, setBusy] = useState(false)
  const sections = useMemo(
    () => (items ? layersByCatalogGroup(items, catalogGroups || EMPTY_LIST) : []),
    [items, catalogGroups],
  )
  const allIds = useMemo(() => (items || []).map((item) => item.id), [items])
  const groupIds = useMemo(() => sections.filter((section) => section.groupId).map((section) => section.groupId), [sections])
  const layerCount = selected.size
  const groupCount = selectedGroups.size
  const selectedCount = layerCount + groupCount
  const allSelected = (allIds.length + groupIds.length) > 0
    && allIds.every((id) => selected.has(id))
    && groupIds.every((id) => selectedGroups.has(id))

  const sectionByLayer = (layerId) => sections.find((section) => section.groupId && section.rows.some((row) => row.id === layerId))

  const isSectionChecked = (section) => {
    if (section.groupId && !section.rows.length) return selectedGroups.has(section.groupId)
    if (!section.rows.length) return false
    const layersOn = section.rows.every((row) => selected.has(row.id))
    if (!section.groupId) return layersOn
    return layersOn && selectedGroups.has(section.groupId)
  }

  const isSectionMixed = (section) => {
    if (!section.rows.length) return false
    const on = section.rows.filter((row) => selected.has(row.id)).length
    return on > 0 && on < section.rows.length
  }

  const applyGroupFlag = (groupId, layersOn) => {
    if (!groupId) return
    setSelectedGroups((current) => {
      const next = new Set(current)
      if (layersOn) next.add(groupId)
      else next.delete(groupId)
      return next
    })
  }

  const toggleOne = (id) => {
    const section = sectionByLayer(id)
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelected(next)
    if (section) applyGroupFlag(section.groupId, section.rows.every((row) => next.has(row.id)))
  }

  const toggleAll = () => {
    if (allSelected) {
      setSelected(new Set())
      setSelectedGroups(new Set())
      return
    }
    setSelected(new Set(allIds))
    setSelectedGroups(new Set(groupIds))
  }

  const toggleSection = (section) => {
    const ids = section.rows.map((row) => row.id)
    const turningOff = isSectionChecked(section)
    setSelected((current) => {
      const next = new Set(current)
      if (turningOff) ids.forEach((id) => next.delete(id))
      else ids.forEach((id) => next.add(id))
      return next
    })
    if (section.groupId) applyGroupFlag(section.groupId, !turningOff)
  }

  const clearSelection = () => {
    setSelected(new Set())
    setSelectedGroups(new Set())
  }

  const selectionLabel = layerCount || groupCount
    ? [
      layerCount ? `${layerCount} layer${layerCount === 1 ? '' : 's'}` : '',
      groupCount ? `${groupCount} group${groupCount === 1 ? '' : 's'}` : '',
    ].filter(Boolean).join(', ') + ' selected'
    : '0 selected'

  const groupRows = useMemo(() => sections.filter((section) => section.groupId).map((section) => section.group), [sections])

  const saveOrder = async (request, failure) => {
    setBusy(true)
    try {
      await request()
      await Promise.all([load(), loadGroups()])
      await refreshSession().catch(() => {})
    } catch (error) {
      push(error?.message || failure, 'error')
    } finally {
      setBusy(false)
    }
  }

  const moveGroup = (index, delta) => {
    const next = moveRow(groupRows, index, delta)
    if (!next) return
    saveOrder(() => post('/map/draw-order', { groupIds: next.map((group) => group.id) }), 'The group order could not be saved.')
  }

  const moveLayer = (section, index, delta) => {
    const next = moveRow(section.rows, index, delta)
    if (!next) return
    const ids = next.map((row) => row.id)
    saveOrder(
      section.groupId
        ? () => post(`/map/layer-groups/${section.groupId}/member-order`, { layerIds: ids })
        : () => post('/map/draw-order', { layerIds: ids }),
      'The layer order could not be saved.',
    )
  }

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
      const owning = sectionByLayer(deleting.id)
      if (owning) applyGroupFlag(owning.groupId, false)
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
      setSelectedGroups((current) => {
        const next = new Set(current)
        next.delete(deletingGroup.id)
        return next
      })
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
    const layerIds = [...selected]
    const groupsToDelete = [...selectedGroups]
    if (!layerIds.length && !groupsToDelete.length) return
    setBusy(true)
    try {
      let removedLayers = 0
      if (layerIds.length) {
        const result = await post('/map/layers/bulk-delete', { ids: layerIds })
        removedLayers = result.deleted || 0
        setSelected(new Set())
      }
      const failedGroups = []
      if (groupsToDelete.length) {
        const outcomes = await Promise.all(groupsToDelete.map(async (id) => {
          try {
            await del(`/map/layer-groups/${id}`)
            return null
          } catch (error) {
            if (error?.status === 404 || error?.code === 'NOT_FOUND') return null
            return error?.message || 'A group could not be deleted.'
          }
        }))
        outcomes.forEach((message, index) => {
          if (message) failedGroups.push({ id: groupsToDelete[index], message })
        })
        setSelectedGroups(new Set(failedGroups.map((item) => item.id)))
      }
      const removedGroups = groupsToDelete.length - failedGroups.length
      if (!failedGroups.length) {
        const parts = []
        if (removedLayers) parts.push(`${removedLayers} layer${removedLayers === 1 ? '' : 's'}`)
        if (removedGroups) parts.push(`${removedGroups} group${removedGroups === 1 ? '' : 's'}`)
        push(parts.length ? `Deleted ${parts.join(' and ')}.` : 'Nothing was left to delete.', parts.length ? 'success' : 'warning')
        setBulkDeleteOpen(false)
      } else if (removedLayers || removedGroups) {
        push(`Removed what it could. ${failedGroups.length} group${failedGroups.length === 1 ? '' : 's'} stayed: ${failedGroups[0].message}`, 'error')
        setBulkDeleteOpen(false)
      } else {
        push(failedGroups[0]?.message || 'Delete failed.', 'error')
      }
      await load()
      await loadGroups()
      await refreshSession().catch(() => {})
    } catch (error) {
      push(error?.message || 'Delete failed. Nothing else was removed after this error.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const confirmBulkEdit = async () => {
    if (!layerCount) return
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
      {!items.length && !catalogGroups.length ? (
        <Box sx={{ py: 6, px: 3, textAlign: 'center', border: 1, borderColor: 'divider', borderStyle: 'dashed', borderRadius: 2 }}>
          <Typography variant="h6" sx={{ mb: 2 }}>No Layers Yet</Typography>
          <Stack direction="row" spacing={1} useFlexGap sx={{ justifyContent: 'center', flexWrap: 'wrap' }}>
            <CreateAction label="Create Layer" onClick={() => navigate('/map/layers/new')} />
            <IconAction label="Import" icon={<FileDownloadOutlinedIcon fontSize="small" />} variant="contained" onClick={() => navigate('/map/import')} />
          </Stack>
        </Box>
      ) : (
        <>
          <SelectionBar
            checked={allSelected}
            indeterminate={selectedCount > 0 && !allSelected}
            onToggle={toggleAll}
            summary={selectionLabel}
            actions={(
              <>
                <IconAction
                  label="Edit selected"
                  icon={<EditOutlinedIcon fontSize="small" />}
                  disabled={!layerCount || busy}
                  onClick={() => { setBulkEdit(EMPTY_BULK_EDIT); setBulkEditOpen(true) }}
                />
                <IconAction
                  label="Delete selected"
                  icon={<DeleteOutlinedIcon fontSize="small" />}
                  color="error"
                  disabled={!selectedCount || busy}
                  onClick={() => setBulkDeleteOpen(true)}
                />
              </>
            )}
          />
          {sections.map((section) => {
            const groupIndex = section.groupId ? groupRows.findIndex((group) => group.id === section.groupId) : -1
            return (
            <CollapsibleField
              key={section.key}
              title={`${section.title}${section.rows.length ? ` (${section.rows.length})` : ''}`}
              defaultOpen={section.key === 'unassigned'}
              leading={(
                <Checkbox
                  size="small"
                  checked={isSectionChecked(section)}
                  indeterminate={isSectionMixed(section)}
                  onChange={() => toggleSection(section)}
                  onClick={(event) => event.stopPropagation()}
                  inputProps={{ 'aria-label': `Select ${section.title}` }}
                  sx={{ p: 0.5 }}
                />
              )}
              actions={section.groupId ? (
                <>
                  <StateTags item={section.group} />
                  <MoveActions
                    label="Group"
                    disabled={busy}
                    canUp={canMove(groupRows, groupIndex, -1)}
                    canDown={canMove(groupRows, groupIndex, 1)}
                    onUp={() => moveGroup(groupIndex, -1)}
                    onDown={() => moveGroup(groupIndex, 1)}
                  />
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
                {!section.rows.length ? (
                  <Typography variant="body2" color="text.secondary" sx={{ px: 0.5, py: 1 }}>
                    No layers in this group yet.
                  </Typography>
                ) : null}
                {section.rows.map((item, index) => {
                  const checked = selected.has(item.id)
                  return (
                    <EntityCard
                      key={item.id}
                      title={item.label || item.code}
                      selected={checked}
                      chip={<StateTags item={item} inGroup={Boolean(section.groupId)} />}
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
                          <MoveActions
                            label="Layer"
                            disabled={busy}
                            canUp={canMove(section.rows, index, -1)}
                            canDown={canMove(section.rows, index, 1)}
                            onUp={() => moveLayer(section, index, -1)}
                            onDown={() => moveLayer(section, index, 1)}
                          />
                          <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => navigate(`/map/layers/${item.id}`)} />
                          <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} color="error" disabled={busy} onClick={() => setDeleting(item)} />
                        </>
                      }
                    />
                  )
                })}
              </Stack>
            </CollapsibleField>
            )
          })}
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
        title={layerCount && groupCount
          ? `Delete ${layerCount} layer${layerCount === 1 ? '' : 's'} and ${groupCount} group${groupCount === 1 ? '' : 's'}?`
          : groupCount
            ? `Delete ${groupCount} group${groupCount === 1 ? '' : 's'}?`
            : `Delete ${layerCount} layer${layerCount === 1 ? '' : 's'}?`}
        message={groupCount
          ? 'Selected layers are removed. A checked group is removed too, including a group that has no layers.'
          : 'Selected layers will be removed.'}
        confirmLabel="Delete"
        busy={busy}
        onClose={() => { if (!busy) setBulkDeleteOpen(false) }}
        onConfirm={confirmBulkDelete}
      />
      <Dialog open={bulkEditOpen} onClose={() => { if (!busy) setBulkEditOpen(false) }} fullWidth maxWidth="sm">
        <DialogTitle>Edit {layerCount} layer{layerCount === 1 ? '' : 's'}</DialogTitle>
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
            {BULK_FLAG_FIELDS.map(([name, label]) => (
              <TextField
                key={name}
                select
                size="small"
                label={label}
                value={bulkEdit[name]}
                onChange={(event) => setBulkEdit((current) => ({ ...current, [name]: event.target.value }))}
              >
                <MenuItem value="">No Change</MenuItem>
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

function LayerFields({ form, errors, change, servers, isNew }) {
  const push = useToastStore((state) => state.push)
  const [reading, setReading] = useState(false)
  const canRead = Boolean(form.gisServerId && String(form.wmsLayers || '').trim())

  const readPlaces = async ({ quiet = false } = {}) => {
    if (!canRead) return
    setReading(true)
    try {
      const preview = await get('/map/gs/footprint-places', {
        gisServerId: form.gisServerId,
        wmsLayers: form.wmsLayers.trim(),
      })
      const points = Array.isArray(preview?.points) ? preview.points : []
      change('footprintPoints', points)
      if (!quiet) {
        push(points.length === 1
          ? '1 place read from GeoServer.'
          : `${points.length} places read from GeoServer.`, 'success')
      }
    } catch (error) {
      push(error?.message || 'GeoServer did not return places for this layer.', quiet ? 'warning' : 'error')
    } finally {
      setReading(false)
    }
  }

  const toggleFootprint = (on) => {
    change('footprintEnabled', on)
    if (on && !(form.footprintPoints || []).length && canRead) readPlaces({ quiet: true })
    if (!on) change('footprintPoints', [])
  }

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
        />
        <FormRow>
          {LAYER_TEXT.map(([name, label]) => (
            <Field
              key={name}
              name={name}
              label={label}
              required={name === 'code' || name === 'wmsLayers'}
              form={form}
              errors={errors}
              onChange={change}
              sx={name === 'wmsLayers' || name === 'attribution' || name === 'cqlFilter' || name === 'viewParams'
                ? { gridColumn: '1 / -1' }
                : undefined}
            />
          ))}
        </FormRow>
        <SideMultiSelect
          value={form.sideIds}
          onChange={(ids) => change('sideIds', ids)}
          error={errors.sideIds}
          helperText={errors.sideIds}
        />
        <SearchSelect
          size="small"
          label="Style"
          clearLabel="GeoServer default"
          options={styleChoices(form)}
          value={form.styleName || ''}
          onChange={(id) => change('styleName', id || '')}
          getOptionLabel={(style) => style.name}
          getOptionValue={(style) => style.id}
        />
      </Stack>
      <SectionLabel>Display</SectionLabel>
      <FieldGrid>
        <Field
          name="sortOrder"
          label="Draw Order"
          type="number"
          form={form}
          errors={errors}
          onChange={change}
          placeholder=""
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <Field name="defaultOpacity" label="Opacity" type="number" form={form} errors={errors} onChange={change} slotProps={{ htmlInput: { min: 0, max: 1, step: 0.05 } }} />
        <Field name="minZoom" label="Min Zoom" type="number" form={form} errors={errors} onChange={change} />
        <Field name="maxZoom" label="Max Zoom" type="number" form={form} errors={errors} onChange={change} />
      </FieldGrid>
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {DISPLAY_FLAGS.map(([name, label]) => (
          <Flag key={name} name={name} label={label} form={form} onChange={change} />
        ))}
        {form.layerKind === 'coverage' || form.elevationRaster === true || form.elevationRaster === false ? (
          <Flag
            name="elevationRaster"
            label="Elevation raster"
            form={{ ...form, elevationRaster: form.elevationRaster === true }}
            onChange={(name, on) => change(name, on)}
          />
        ) : null}
      </Stack>
      <SectionLabel>Footprint</SectionLabel>
      <Stack spacing={1.5}>
        <Box>
          <FormControlLabel
            label={<Typography variant="body2">Show Marks When Zoomed Out</Typography>}
            control={<Switch size="small" checked={Boolean(form.footprintEnabled)} onChange={(event) => toggleFootprint(event.target.checked)} />}
            sx={{ mr: 2, ml: 0 }}
          />
        </Box>
        {form.footprintEnabled ? (
          <>
            <FieldGrid wide={2}>
              <Field
                name="footprintMinZoom"
                label="Show from zoom"
                type="number"
                form={form}
                errors={errors}
                onChange={change}
              />
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0, minHeight: 40 }}>
                <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>Symbol</Typography>
                <IconField
                  label="Footprint symbol"
                  value={form.footprintIcon || ''}
                  onChange={(path) => change('footprintIcon', path || '')}
                />
              </Stack>
            </FieldGrid>
            <Stack spacing={0.75}>
              <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {(form.footprintPoints || []).length
                    ? `${form.footprintPoints.length} place${form.footprintPoints.length === 1 ? '' : 's'}`
                    : 'No places yet'}
                </Typography>
                <Button size="small" variant="outlined" disabled={!canRead || reading} onClick={() => readPlaces()}>
                  {reading ? 'Reading…' : 'Read places from GeoServer'}
                </Button>
              </Stack>
              {errors.footprintPoints ? (
                <Typography variant="caption" color="error">{errors.footprintPoints}</Typography>
              ) : null}
            </Stack>
          </>
        ) : null}
      </Stack>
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

  useEffect(() => {
    if (!isNew || !servers.length) return
    const preferred = servers.find((server) => server.defaultServer) || servers[0]
    setForm((current) => (current.gisServerId ? current : { ...current, gisServerId: preferred.id }))
  }, [isNew, servers])

  const change = (name, value) => {
    setForm((current) => ({ ...current, [name]: value }))
    setErrors((current) => (current[name] ? { ...current, [name]: undefined } : current))
  }

  const save = async () => {
    const problems = layerFormErrors(form)
    if (Object.keys(problems).length) {
      setErrors(problems)
      setMessage('Fix The Highlighted Fields Before Saving.')
      return
    }
    setBusy(true)
    setErrors({})
    setMessage('')
    try {
      const body = {
        ...form,
        gisServerId: toNumber(form.gisServerId),
        code: form.code.trim(),
        label: String(form.label || '').trim() || form.code.trim(),
        wmsLayers: String(form.wmsLayers || '').trim(),
        groupName: null,
        sortOrder: toNumber(form.sortOrder),
        defaultOpacity: toNumber(form.defaultOpacity) ?? 1,
        minZoom: toNumber(form.minZoom),
        maxZoom: toNumber(form.maxZoom),
        footprintEnabled: Boolean(form.footprintEnabled),
        footprintMinZoom: toNumber(form.footprintMinZoom),
        footprintMaxZoom: null,
        footprintIcon: form.footprintIcon || null,
        footprintPoints: Array.isArray(form.footprintPoints) ? form.footprintPoints : [],
        sideIds: String(form.sideIds || '').trim() || null,
        styleName: String(form.styleName || '').trim() || null,
        elevationRaster: form.elevationRaster === true ? true : form.elevationRaster === false ? false : null,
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
      <StickyBack title={formModeTitle('Layer', isNew)} onClick={() => navigate('/map/layers')} disabled={busy} />
      <LayerFields form={form} errors={errors} change={change} servers={servers} isNew={isNew} />
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        <IconAction label={busy ? 'Saving…' : isNew ? 'Create Layer' : 'Save Layer'} icon={<SaveOutlinedIcon fontSize="small" />} onClick={save} disabled={busy} variant="contained" />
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
  const change = (name, value) => {
    setForm((current) => ({ ...current, [name]: value }))
    setErrors((current) => (current[name] ? { ...current, [name]: undefined } : current))
  }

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
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 650, letterSpacing: '-0.01em' }}>
          Home View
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
              <FormGrid columns={3}>
                {VIEW_ZOOM.map(([name, label]) => (
                  <Field
                    key={name}
                    name={name}
                    label={label}
                    type="number"
                    form={form}
                    errors={errors}
                    onChange={change}
                  />
                ))}
              </FormGrid>
            </Box>
            <Divider />
            <Box>
              <SectionLabel>Coordinate System</SectionLabel>
              <FormGrid columns={2}>
                <Field name="dataCrs" label="Data CRS" form={form} errors={errors} onChange={change} />
                <Field name="viewCrs" label="Map CRS" form={form} errors={errors} onChange={change} />
              </FormGrid>
            </Box>
            <Divider />
            <Box>
              <SectionLabel>Height And Depth</SectionLabel>
              <Stack spacing={1.25}>
                <FormGrid columns={2}>
                  <SearchSelect
                    size="small"
                    label="Elevation layer"
                    clearLabel="None"
                    options={(layers || []).filter(elevationLayerOption)}
                    value={form.elevationLayerId}
                    onChange={(id) => change('elevationLayerId', id)}
                    getOptionLabel={(layer) => layer.label || layer.code}
                    getOptionValue={(layer) => layer.id}
                  />
                  <Field name="elevationAttribute" label="Elevation property" form={form} errors={errors} onChange={change} />
                </FormGrid>
                <Flag name="elevationPositiveUp" label="Positive value is land height" form={form} onChange={change} />
                <Typography variant="caption" color="text.secondary">
                  The elevation layer is the default DEM for radar and SAGW preview. Saving checks that the layer is a raster coverage with height samples.
                </Typography>
                {form.elevationLayerId ? (
                  <Button
                    size="small"
                    onClick={async () => {
                      try {
                        const result = await verifyDemLayer(form.elevationLayerId)
                        push(result?.message || (result?.ok ? 'DEM layer verified.' : 'DEM check failed.'), result?.ok ? 'success' : 'error')
                      } catch (error) {
                        push(error?.message || 'DEM check failed.', 'error')
                      }
                    }}
                    sx={{ textTransform: 'none', alignSelf: 'flex-start' }}
                  >
                    Verify DEM
                  </Button>
                ) : null}
              </Stack>
            </Box>
            <Divider />
            <Box>
              <SectionLabel>Default Server</SectionLabel>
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
    <ExerciseLayout actions={<CreateAction label="Create Server" onClick={() => navigate('/map/servers/new')} />}>
      <Stack spacing={3} sx={{ width: '100%', maxWidth: 'none' }}>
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
          <CreateAction label="Create" onClick={(event) => setAddMenuEl(event.currentTarget)} />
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
              Create Group
            </MenuItem>
            <MenuItem
              onClick={() => {
                setAddMenuEl(null)
                navigate('/map/layers/new')
              }}
            >
              Create Layer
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
