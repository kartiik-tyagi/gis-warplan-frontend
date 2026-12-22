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
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { createFilterOptions } from '@mui/material/Autocomplete'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import CloseIcon from '@mui/icons-material/Close'
import { canMove, moveRow } from '../../shared/map/drawOrder'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { CreateAction } from '../../shared/ui/CreateAction'
import { EntityCard } from '../../shared/ui/EntityCard'
import { IconAction } from '../../shared/ui/IconAction'
import { LoadingState } from '../../shared/ui/LoadingState'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { SideMultiSelect } from '../../shared/ui/SideMultiSelect'
import { FormGrid, FormRow } from '../../shared/ui/FormGrid'
import { del, get, post, postForm, put } from '../../shared/api/http'
import { sortAlpha } from '../../shared/lib/alphaSort'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { useToastStore } from '../feedback/useToastStore'
import { useSessionStore } from '../session/useSessionStore'
import { isRealtimeConnected, useRealtimeStore } from '../../shared/realtime/useRealtimeStore'
import { PagedTabBar } from '../../shared/ui/PagedTabBar'
import { SelectionBar } from '../../shared/ui/SelectionBar'
import { formModeTitle, StickyBack } from '../../shared/ui/StickyBack'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { DISPLAY_FLAGS, Field, Flag, SectionLabel, toNumber } from './MapFormParts'

function slugCode(value) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64)
}

function detectType(fileName) {
  const lower = String(fileName || '').toLowerCase()
  if (lower.endsWith('.zip')) return 'SHAPEFILE_ZIP'
  if (lower.endsWith('.geojson') || lower.endsWith('.json')) return 'GEOJSON'
  if (lower.endsWith('.tif') || lower.endsWith('.tiff')) return 'GEOTIFF'
  if (lower.endsWith('.dt0') || lower.endsWith('.dt1') || lower.endsWith('.dt2') || lower.endsWith('.dted')) return 'DTED'
  return ''
}

const DEFAULT_IMPORT_PROPS = {
  transparent: true,
  active: true,
  defaultVisible: true,
  baseLayer: false,
  visibilityChosen: false,
}

const LARGE_IMPORT = 8

function importDefaults(selectedCount) {
  return {
    ...DEFAULT_IMPORT_PROPS,
    defaultVisible: selectedCount + 1 < LARGE_IMPORT,
  }
}

const IMPORT_PAGE_SIZE = 40

/** Equal flex width for GIS server dropdown and Search — keep natural small-field height so labels float. */
const IMPORT_TOOL_FIELD_SX = {
  flex: '1 1 160px',
  minWidth: 0,
  maxWidth: '100%',
  width: 'auto',
}

function ImportPropToggles({ value, onChange }) {
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
      {DISPLAY_FLAGS.map(([key, label]) => (
        <Flag key={key} name={key} label={label} form={value || {}} onChange={(name, on) => onChange({ ...value, [name]: on })} />
      ))}
    </Stack>
  )
}

function baseName(fileName) {
  return String(fileName || 'layer').replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_\-]+/g, '_')
}

function useServers() {
  const [servers, setServers] = useState(EMPTY_LIST)
  useEffect(() => {
    get('/map/servers').then((rows) => setServers(rows || EMPTY_LIST)).catch(() => setServers(EMPTY_LIST))
  }, [])
  return servers
}

export function MapPublishPage() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const refreshSession = useSessionStore((state) => state.refresh)
  const servers = useServers()
  const [step, setStep] = useState(0)
  const [serverId, setServerId] = useState('')
  const [workspace, setWorkspace] = useState('')
  const [policy, setPolicy] = useState('SKIP')
  const [defaultCrs, setDefaultCrs] = useState('EPSG:4326')
  const [bboxPolicy, setBboxPolicy] = useState('SKIP')
  const [bbox, setBbox] = useState(EMPTY_BBOX)
  const [items, setItems] = useState([])
  const [dryRun, setDryRun] = useState(null)
  const [job, setJob] = useState(null)
  const [busy, setBusy] = useState(false)
  const [styles, setStyles] = useState(EMPTY_LIST)
  const [tab, setTab] = useState(0)
  const [postgis, setPostgis] = useState({
    host: 'localhost', port: 5432, database: '', schema: 'public', username: '', password: '', storeName: 'postgis', tables: '',
  })

  useEffect(() => {
    if (!serverId && servers.length) {
      const preferred = servers.find((item) => item.defaultServer) || servers[0]
      setServerId(String(preferred.id))
      setWorkspace(preferred.workspaceDefault || 'ne')
    }
  }, [servers, serverId])

  useEffect(() => {
    if (!serverId) return undefined
    let live = true
    get('/map/styles', { gisServerId: serverId }).then((rows) => {
      if (live) setStyles(Array.isArray(rows) ? rows : EMPTY_LIST)
    }).catch(() => {
      if (live) setStyles(EMPTY_LIST)
    })
    return () => { live = false }
  }, [serverId])

  const liveJob = useRealtimeStore((state) => (job?.id ? state.publishById[String(job.id)] : null))
  const liveStatus = useRealtimeStore((state) => state.status)

  useEffect(() => {
    if (!liveJob?.id || !job?.id || String(liveJob.id) !== String(job.id)) return
    setJob((current) => {
      if (!current) return current
      return {
        ...current,
        status: liveJob.status || current.status,
        totalItems: liveJob.totalItems ?? current.totalItems,
        succeededItems: liveJob.succeededItems ?? current.succeededItems,
        failedItems: liveJob.failedItems ?? current.failedItems,
        skippedItems: liveJob.skippedItems ?? current.skippedItems,
        message: liveJob.message || current.message,
      }
    })
  }, [liveJob, job?.id])

  useEffect(() => {
    if (!job?.id) return undefined
    if (['COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED'].includes(job.status)) return undefined
    if (liveStatus === 'connected' || isRealtimeConnected()) return undefined
    const timer = setInterval(() => {
      get(`/map/publish/jobs/${job.id}`)
        .then((next) => setJob(next))
        .catch(() => {})
    }, 1500)
    return () => clearInterval(timer)
  }, [job?.id, job?.status, liveStatus])

  const groups = useMemo(() => {
    const counts = new Map()
    items.forEach((item) => {
      const key = item.groupCode || 'Ungrouped'
      counts.set(key, (counts.get(key) || 0) + 1)
    })
    return [...counts.entries()]
  }, [items])

  const onFiles = (fileList) => {
    const next = [...items]
    Array.from(fileList || []).forEach((file) => {
      const type = detectType(file.name)
      if (!type) {
        push(`Unsupported file: ${file.name}`, 'warning')
        return
      }
      if (file.size > 512 * 1024 * 1024) {
        push(`${file.name} is larger than 512 MiB.`, 'warning')
        return
      }
      next.push({
        clientKey: `${file.name}-${file.size}-${file.lastModified}`,
        file,
        fileName: file.name,
        sourceType: type,
        targetLayerName: baseName(file.name),
        title: baseName(file.name),
        groupCode: '',
        styleName: '',
      })
    })
    setItems(next)
  }

  const runDryRun = async () => {
    if (!manualBoundsOk(bboxPolicy, bbox, push)) return
    setBusy(true)
    try {
      const result = await post('/map/publish/dry-run', {
        gisServerId: Number(serverId),
        workspace,
        overwritePolicy: policy,
        items: items.map((item) => ({
          clientKey: item.clientKey,
          sourceType: item.sourceType,
          fileName: item.fileName,
          tableName: item.tableName,
          targetLayerName: item.targetLayerName,
          groupCode: item.groupCode || null,
        })),
      })
      setDryRun(result)
      setStep(4)
    } catch (error) {
      push(error?.message || 'Dry-run failed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const publishFiles = async () => {
    if (!manualBoundsOk(bboxPolicy, bbox, push)) return
    setBusy(true)
    try {
      const form = new FormData()
      const manifest = {
        gisServerId: Number(serverId),
        workspace,
        overwritePolicy: policy,
        defaultCrs,
        syncGroups: false,
        bboxPolicy,
        ...(bboxPolicy === 'MANUAL' ? bboxPayload(bbox) : {}),
        items: items.map((item) => ({
          clientKey: item.clientKey,
          fileField: item.clientKey,
          fileName: item.fileName,
          sourceType: item.sourceType,
          targetLayerName: item.targetLayerName,
          groupCode: item.groupCode || null,
          styleName: item.styleName || null,
          title: item.targetLayerName || item.title,
        })),
      }
      form.append('manifest', new Blob([JSON.stringify(manifest)], { type: 'application/json' }))
      items.forEach((item) => {
        if (item.file) form.append('files', item.file, item.fileName)
      })
      const created = await postForm('/map/publish/jobs', form)
      setJob(created)
      setStep(5)
      push('Publish job started.', 'success')
    } catch (error) {
      push(error?.message || 'Could not start publish job.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const publishPostgis = async () => {
    if (!manualBoundsOk(bboxPolicy, bbox, push)) return
    setBusy(true)
    try {
      const tables = String(postgis.tables || '')
        .split(/[\n,]+/)
        .map((value) => value.trim())
        .filter(Boolean)
        .map((tableName) => ({
          tableName,
          targetLayerName: tableName,
          groupCode: items[0]?.groupCode || null,
          title: tableName,
        }))
      const created = await post('/map/publish/jobs/postgis', {
        gisServerId: Number(serverId),
        workspace,
        overwritePolicy: policy,
        defaultCrs,
        storeName: postgis.storeName,
        host: postgis.host,
        port: Number(postgis.port) || 5432,
        database: postgis.database,
        schema: postgis.schema,
        username: postgis.username,
        password: postgis.password,
        syncGroups: false,
        bboxPolicy,
        ...(bboxPolicy === 'MANUAL' ? bboxPayload(bbox) : {}),
        tables,
      })
      setJob(created)
      setStep(5)
      push('PostGIS publish job started.', 'success')
    } catch (error) {
      push(error?.message || 'Could not start PostGIS job.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const retryFailed = async () => {
    if (!job?.id) return
    try {
      const next = await post(`/map/publish/jobs/${job.id}/retry`)
      setJob(next)
      push('Retrying failed items.', 'success')
    } catch (error) {
      push(error?.message || 'Retry failed.', 'error')
    }
  }

  const cancelJob = async () => {
    if (!job?.id) return
    try {
      const next = await post(`/map/publish/jobs/${job.id}/cancel`)
      setJob(next)
    } catch (error) {
      push(error?.message || 'Cancel failed.', 'error')
    }
  }

  const done = async () => {
    await refreshSession().catch(() => {})
    navigate('/')
  }

  return (
    <ExerciseLayout>
      <Stack spacing={2}>
        <PagedTabBar
          tabs={[
            { id: 0, label: 'Files' },
            { id: 1, label: 'PostGIS' },
            { id: 2, label: 'Job history' },
          ]}
          value={tab}
          onChange={(value) => {
            if (value === 2) {
              navigate('/map/publish/jobs')
              return
            }
            setTab(value)
          }}
        />

        {tab === 0 ? (
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
              {[0, 1, 2, 3, 4, 5].map((value) => (
                <Chip key={value} size="small" label={['Source', 'Names', 'Groups', 'Options', 'Dry-run', 'Run'][value]} color={step === value ? 'primary' : 'default'} onClick={() => setStep(value)} />
              ))}
            </Stack>

            {step === 0 ? (
              <Stack spacing={1.5}>
                <SearchSelect
                  size="small"
                  label="GIS server"
                  value={serverId}
                  onChange={setServerId}
                  options={servers}
                  getOptionLabel={(item) => item.name || item.code}
                  getOptionValue={(item) => item.id}
                />
                <Button variant="outlined" component="label" startIcon={<CloudUploadOutlinedIcon />}>
                  Add files
                  <input hidden multiple type="file" accept=".zip,.geojson,.json,.tif,.tiff,.dt0,.dt1,.dt2,.dted" onChange={(event) => onFiles(event.target.files)} />
                </Button>
                <Typography variant="body2" color="text.secondary">{items.length} file(s) selected. Each file can be up to 512 MiB.</Typography>
                <Button variant="contained" disabled={!items.length || !serverId} onClick={() => setStep(1)}>Next</Button>
              </Stack>
            ) : null}

            {step === 1 ? (
              <Stack spacing={1.25}>
                {items.map((item, index) => (
                  <FormRow key={item.clientKey}>
                    <TextField size="small" label="File" value={item.fileName} disabled fullWidth />
                    <TextField size="small" label="Type" value={item.sourceType} disabled fullWidth />
                    <TextField
                      size="small"
                      label="Layer Name"
                      value={item.targetLayerName}
                      onChange={(event) => {
                        const next = [...items]
                        next[index] = { ...item, targetLayerName: event.target.value, title: event.target.value }
                        setItems(next)
                      }}
                      fullWidth
                    />
                  </FormRow>
                ))}
                <Stack direction="row" spacing={1}>
                  <Button onClick={() => setStep(0)}>Back</Button>
                  <Button variant="contained" onClick={() => setStep(2)}>Next</Button>
                </Stack>
              </Stack>
            ) : null}

            {step === 2 ? (
              <Stack spacing={1.25}>
                {groups.map(([name, count]) => (
                  <Chip key={name} label={`${name}: ${count}`} sx={{ mr: 1 }} />
                ))}
                {items.map((item, index) => (
                  <FormRow key={item.clientKey}>
                    <TextField size="small" label="Layer" value={item.targetLayerName} disabled fullWidth />
                    <TextField
                      size="small"
                      label="Group"
                      value={item.groupCode}
                      onChange={(event) => {
                        const next = [...items]
                        next[index] = { ...item, groupCode: event.target.value.trim() }
                        setItems(next)
                      }}
                      fullWidth
                    />
                    <TextField
                      select
                      size="small"
                      label="Style"
                      value={item.styleName || ''}
                      onChange={(event) => {
                        const next = [...items]
                        next[index] = { ...item, styleName: event.target.value }
                        setItems(next)
                      }}
                      fullWidth
                    >
                      <MenuItem value="">GeoServer default</MenuItem>
                      {styles.map((style) => (
                        <MenuItem key={style.id || style.name} value={style.name}>{style.name}</MenuItem>
                      ))}
                    </TextField>
                  </FormRow>
                ))}
                <Stack direction="row" spacing={1}>
                  <Button onClick={() => setStep(1)}>Back</Button>
                  <Button variant="contained" onClick={() => setStep(3)}>Next</Button>
                </Stack>
              </Stack>
            ) : null}

            {step === 3 ? (
              <Stack spacing={1.5}>
                <TextField size="small" label="Workspace" value={workspace} onChange={(event) => setWorkspace(event.target.value)} />
                <TextField select size="small" label="Overwrite Policy" value={policy} onChange={(event) => setPolicy(event.target.value)}>
                  <MenuItem value="SKIP">Skip Existing</MenuItem>
                  <MenuItem value="RENAME">Rename</MenuItem>
                  <MenuItem value="OVERWRITE">Overwrite</MenuItem>
                </TextField>
                <TextField size="small" label="Default CRS" value={defaultCrs} onChange={(event) => setDefaultCrs(event.target.value)} />
                <TextField select size="small" label="Bounding Boxes" value={bboxPolicy} onChange={(event) => {
                  const next = event.target.value
                  if (next === 'MANUAL') {
                    setBbox((current) => (bboxFilled(current) ? current : (crsBoxes(defaultCrs) || current)))
                  }
                  setBboxPolicy(next)
                }}>
                  <MenuItem value="SKIP">Skip</MenuItem>
                  <MenuItem value="DATA">From Data</MenuItem>
                  <MenuItem value="CRS">From CRS Bounds</MenuItem>
                  <MenuItem value="MANUAL">Enter Values</MenuItem>
                </TextField>
                {bboxPolicy === 'MANUAL' || (bboxPolicy === 'CRS' && crsBoxes(defaultCrs)) ? (
                  <BBoxFields
                    value={bboxPolicy === 'CRS' ? crsBoxes(defaultCrs) : bbox}
                    disabled={bboxPolicy === 'CRS'}
                    onChange={setBbox}
                  />
                ) : null}
                <Stack direction="row" spacing={1}>
                  <Button onClick={() => setStep(2)}>Back</Button>
                  <Button variant="contained" disabled={busy} onClick={runDryRun}>Dry-run</Button>
                </Stack>
              </Stack>
            ) : null}

            {step === 4 ? (
              <Stack spacing={1.5}>
                {dryRun?.connectionError ? <Alert severity="error">{dryRun.connectionError}</Alert> : null}
                <Alert severity={dryRun?.ok ? 'success' : 'warning'}>
                  {dryRun?.ok ? 'Dry-run passed.' : 'Dry-run found issues.'}
                </Alert>
                {(dryRun?.items || []).map((row) => (
                  <Typography key={row.clientKey} variant="body2">
                    {row.targetLayerName}: {row.ok ? 'OK' : (row.problems || []).join(', ')}
                    {row.existsOnGeoServer ? ' (exists)' : ''}
                  </Typography>
                ))}
                <Stack direction="row" spacing={1}>
                  <Button onClick={() => setStep(3)}>Back</Button>
                  <Button variant="contained" disabled={busy || !items.length} onClick={publishFiles}>Publish</Button>
                </Stack>
              </Stack>
            ) : null}

            {step === 5 && job ? (
              <Stack spacing={1.5}>
                <Typography variant="subtitle1">Job #{job.id} — {job.status}</Typography>
                <LinearProgress variant={job.totalItems ? 'determinate' : 'indeterminate'} value={job.totalItems ? ((job.succeededItems + job.failedItems + job.skippedItems) / job.totalItems) * 100 : 0} />
                <Typography variant="body2">{job.succeededItems} ok · {job.failedItems} failed · {job.skippedItems} skipped / {job.totalItems}</Typography>
                <Stack spacing={0.75} sx={{ maxHeight: 360, overflow: 'auto' }}>
                  {(job.items || []).map((item) => (
                    <Alert
                      key={item.id}
                      severity={item.status === 'FAILED' ? 'error' : item.status === 'SKIPPED' ? 'warning' : item.status === 'SUCCEEDED' ? 'success' : 'info'}
                    >
                      {item.targetLayerName} [{item.groupCode || '—'}] — {item.status}
                      {item.errorMessage ? ` — ${item.errorMessage}` : ''}
                      {item.resultNote ? ` — ${item.resultNote}` : ''}
                    </Alert>
                  ))}
                </Stack>
                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
                  {!['COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED'].includes(job.status) ? (
                    <Button color="warning" onClick={cancelJob}>Cancel</Button>
                  ) : null}
                  {job.failedItems > 0 ? <Button onClick={retryFailed}>Retry failed</Button> : null}
                  <Button variant="contained" onClick={done}>Done — open map</Button>
                  <Button onClick={() => navigate('/map/layers')}>Edit Layers</Button>
                </Stack>
              </Stack>
            ) : null}
          </Stack>
        ) : null}

        {tab === 1 ? (
          <Stack spacing={1.5}>
            <SearchSelect
              size="small"
              label="GIS server"
              value={serverId}
              onChange={setServerId}
              options={servers}
              getOptionLabel={(item) => item.name || item.code}
              getOptionValue={(item) => item.id}
            />
            <FormRow>
              {['host', 'port', 'database', 'schema', 'username', 'password', 'storeName'].map((name) => (
                <TextField
                  key={name}
                  size="small"
                  type={name === 'password' ? 'password' : 'text'}
                  label={name}
                  value={postgis[name]}
                  onChange={(event) => setPostgis((current) => ({ ...current, [name]: event.target.value }))}
                  fullWidth
                />
              ))}
            </FormRow>
            <TextField
              size="small"
              label="Tables"
              value={postgis.tables}
              onChange={(event) => setPostgis((current) => ({ ...current, tables: event.target.value }))}
              multiline
              minRows={3}
              fullWidth
              sx={{ width: '100%', maxWidth: 'none' }}
            />
            <TextField size="small" label="Workspace" value={workspace} onChange={(event) => setWorkspace(event.target.value)} fullWidth />
            <Button variant="contained" disabled={busy || !serverId || !postgis.database || !postgis.tables.trim()} onClick={publishPostgis}>
              Publish tables
            </Button>
          </Stack>
        ) : null}
      </Stack>
    </ExerciseLayout>
  )
}

export function MapPublishJobsPage() {
  const navigate = useNavigate()
  const [jobs, setJobs] = useState(null)
  const push = useToastStore((state) => state.push)

  const load = useCallback(async () => {
    try {
      setJobs(await get('/map/publish/jobs') || EMPTY_LIST)
    } catch (error) {
      setJobs(EMPTY_LIST)
      push(error?.message || 'Could not load jobs.', 'error')
    }
  }, [push])

  useEffect(() => { load() }, [load])

  if (!jobs) return <ExerciseLayout><LoadingState label="Loading jobs" /></ExerciseLayout>

  return (
    <ExerciseLayout>
      <Stack spacing={1}>
        <IconAction label="Refresh" icon={<RefreshOutlinedIcon fontSize="small" />} onClick={load} />
        {!jobs.length ? <Typography color="text.secondary">No publish jobs yet.</Typography> : null}
        {jobs.map((job) => (
          <EntityCard
            key={job.id}
            title={`Job #${job.id} — ${job.status}`}
            active={job.status === 'RUNNING' || job.status === 'QUEUED'}
            actions={<IconAction label="Open" icon={<ArrowBackIcon fontSize="small" sx={{ transform: 'rotate(180deg)' }} />} onClick={() => navigate(`/map/publish/jobs/${job.id}`)} />}
          />
        ))}
      </Stack>
    </ExerciseLayout>
  )
}

export function MapPublishJobDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [job, setJob] = useState(null)
  const push = useToastStore((state) => state.push)
  const liveStatus = useRealtimeStore((state) => state.status)
  const liveJob = useRealtimeStore((state) => state.publishById[String(id)])

  useEffect(() => {
    let live = true
    const pull = () => get(`/map/publish/jobs/${id}`).then((row) => { if (live) setJob(row) }).catch((error) => push(error?.message || 'Job missing.', 'error'))
    pull()
    if (liveStatus === 'connected' || isRealtimeConnected()) {
      return () => { live = false }
    }
    const timer = setInterval(pull, 1500)
    return () => { live = false; clearInterval(timer) }
  }, [id, push, liveStatus])

  useEffect(() => {
    if (!liveJob?.id) return
    get(`/map/publish/jobs/${id}`).then(setJob).catch(() => {})
  }, [id, liveJob?.status, liveJob?.succeededItems, liveJob?.failedItems, liveJob?.skippedItems])

  if (!job) return <ExerciseLayout><LoadingState label="Loading job" /></ExerciseLayout>

  return (
    <ExerciseLayout>
      <Stack spacing={1.25}>
        <IconAction label="Back" icon={<ArrowBackIcon fontSize="small" />} onClick={() => navigate('/map/publish/jobs')} />
        <Typography>Job #{job.id} — {job.status} — {job.message || ''}</Typography>
        <LinearProgress variant="determinate" value={job.totalItems ? ((job.succeededItems + job.failedItems + job.skippedItems) / job.totalItems) * 100 : 0} />
        {(job.items || []).map((item) => (
          <Alert
            key={item.id}
            severity={item.status === 'FAILED' ? 'error' : item.status === 'SKIPPED' ? 'warning' : item.status === 'SUCCEEDED' ? 'success' : 'info'}
          >
            {item.targetLayerName} · {item.status}{item.errorMessage ? ` — ${item.errorMessage}` : ''}{item.resultNote ? ` — ${item.resultNote}` : ''}
          </Alert>
        ))}
      </Stack>
    </ExerciseLayout>
  )
}

const groupFilter = createFilterOptions({ stringify: (option) => option?.label || option?.inputValue || '' })

/** Compact freeSolo group picker — keep width tight; empty clears group. */
function GroupCombo({ value, onChange, options, disabled, label = 'Group', sx }) {
  const selected = value
    ? options.find((item) => item.label.toLowerCase() === value.toLowerCase() || item.code.toLowerCase() === value.toLowerCase())
      || { label: value, code: value, inputValue: value }
    : null

  return (
    <Autocomplete
      size="small"
      freeSolo
      selectOnFocus
      clearOnBlur
      handleHomeEndKeys
      disabled={disabled}
      options={options}
      value={selected}
      sx={[{ width: '100%', minWidth: 0, maxWidth: '100%' }, sx]}
      filterOptions={(items, params) => {
        const filtered = groupFilter(items, params)
        const typed = params.inputValue.trim()
        if (!typed) return filtered
        const exists = items.some((item) => item.label.toLowerCase() === typed.toLowerCase()
          || item.code.toLowerCase() === typed.toLowerCase())
        if (!exists) {
          filtered.push({
            inputValue: typed,
            label: `Create “${typed}”`,
            code: typed,
            isNew: true,
          })
        }
        return filtered
      }}
      getOptionLabel={(option) => {
        if (typeof option === 'string') return option
        if (option.isNew) return option.inputValue || option.label
        return option.label || option.code || ''
      }}
      isOptionEqualToValue={(left, right) =>
        String(left?.code || left?.label || '').toLowerCase() === String(right?.code || right?.label || '').toLowerCase()
      }
      onChange={(_, next) => {
        if (!next) {
          onChange('')
          return
        }
        if (typeof next === 'string') {
          onChange(next.trim())
          return
        }
        onChange((next.inputValue || next.label || next.code || '').trim())
      }}
      renderOption={(props, option) => {
        const { key, ...rest } = props
        return (
          <li key={key} {...rest}>
            {option.isNew ? option.label : option.label}
          </li>
        )
      }}
      renderInput={(params) => (
        <TextField {...params} label={label} placeholder="—" />
      )}
    />
  )
}

export function MapImportPage() {
  const push = useToastStore((state) => state.push)
  const refreshSession = useSessionStore((state) => state.refresh)
  const servers = useServers()
  const [serverId, setServerId] = useState('')
  const [tab, setTab] = useState(0)
  const [discover, setDiscover] = useState(null)
  /** @type {[Record<string, object>, Function]} */
  const [selected, setSelected] = useState({})
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [busy, setBusy] = useState(false)
  const [importEditOpen, setImportEditOpen] = useState(false)
  const [importEdit, setImportEdit] = useState({ group: '', transparent: '', active: '', defaultVisible: '', baseLayer: '' })

  useEffect(() => {
    if (!serverId && servers.length) setServerId(String((servers.find((item) => item.defaultServer) || servers[0]).id))
  }, [servers, serverId])

  const appGroups = useMemo(() => {
    const rows = discover?.appGroups || []
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      label: row.label || row.code,
    }))
  }, [discover])

  const refresh = async () => {
    if (!serverId) return
    setBusy(true)
    try {
      setDiscover(await get('/map/gs/discover', { gisServerId: serverId }))
      setSelected({})
      setSearch('')
      setPage(0)
    } catch (error) {
      push(error?.message || 'Could not discover GeoServer catalog.', 'error')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { if (serverId) refresh() }, [serverId])

  const allRows = sortAlpha(tab === 0 ? (discover?.layers || []) : (discover?.layerGroups || []), (row) => row.name)
  const query = search.trim().toLowerCase()
  const filteredRows = useMemo(() => {
    if (!query) return allRows
    return allRows.filter((row) => String(row.name || '').toLowerCase().includes(query))
  }, [allRows, query])
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / IMPORT_PAGE_SIZE))
  const safePage = Math.min(page, pageCount - 1)
  const pageRows = filteredRows.slice(safePage * IMPORT_PAGE_SIZE, (safePage + 1) * IMPORT_PAGE_SIZE)
  const selectedNames = Object.keys(selected)
  const filteredNames = filteredRows.map((row) => row.name).filter(Boolean)
  const selectedInFilter = filteredNames.filter((name) => selected[name])
  const allFiltered = filteredNames.length > 0 && selectedInFilter.length === filteredNames.length
  const someFiltered = selectedInFilter.length > 0 && !allFiltered

  const toggleFiltered = () => {
    setSelected((current) => {
      const next = { ...current }
      if (allFiltered) {
        for (const name of filteredNames) delete next[name]
      } else {
        for (const name of filteredNames) {
          if (!next[name]) next[name] = { group: '', ...importDefaults(Object.keys(next).length) }
        }
      }
      return next
    })
  }

  useEffect(() => {
    setPage(0)
  }, [query, tab])

  const toggle = (name) => {
    setSelected((current) => {
      const next = { ...current }
      if (next[name]) delete next[name]
      else next[name] = { group: '', ...importDefaults(Object.keys(current).length) }
      return next
    })
  }

  const patchSelected = (name, patch) => {
    setSelected((current) => {
      if (!current[name]) {
        return { ...current, [name]: { group: '', ...importDefaults(Object.keys(current).length), ...patch } }
      }
      return { ...current, [name]: { ...current[name], ...patch } }
    })
  }

  const applyImportEdit = () => {
    const groupName = String(importEdit.group || '').trim()
    const flags = ['transparent', 'active', 'defaultVisible', 'baseLayer']
    const anyFlag = flags.some((key) => importEdit[key] !== '')
    if (!groupName && !anyFlag) {
      push('Choose a group or at least one option.', 'warning')
      return
    }
    setSelected((current) => {
      const next = { ...current }
      for (const name of Object.keys(next)) {
        const row = { ...next[name] }
        if (groupName) row.group = groupName
        for (const key of flags) {
          if (importEdit[key] === 'true') row[key] = true
          if (importEdit[key] === 'false') row[key] = false
          if (key === 'defaultVisible' && (importEdit[key] === 'true' || importEdit[key] === 'false')) {
            row.visibilityChosen = true
          }
        }
        next[name] = row
      }
      return next
    })
    setImportEditOpen(false)
    push(`Updated ${selectedNames.length} selected layer(s). Import when you are ready.`, 'success')
  }

  const importSelected = async () => {
    if (!selectedNames.length || busy) return
    setBusy(true)
    try {
      const large = selectedNames.length >= LARGE_IMPORT
      const visibleFor = (name) => {
        const row = selected[name]
        if (row?.visibilityChosen) return row.defaultVisible !== false
        if (large) return false
        return row?.defaultVisible !== false
      }
      if (tab === 0) {
        const result = await post('/map/gs/import-layers', {
          gisServerId: Number(serverId),
          layers: selectedNames.map((name) => ({
            wmsLayers: name,
            groupCode: selected[name]?.group?.trim() || null,
            transparent: selected[name]?.transparent !== false,
            active: selected[name]?.active !== false,
            defaultVisible: visibleFor(name),
            baseLayer: Boolean(selected[name]?.baseLayer),
          })),
        })
        const failed = Array.isArray(result.results) ? result.results.filter((row) => row.status === 'failed') : []
        const groupNote = result.groupsUpdated ? `, ${result.groupsUpdated} group(s) updated` : ''
        const failNote = failed.length ? ` ${failed.length} failed: ${failed[0].reason || failed[0].wmsLayers}.` : ''
        const warning = Array.isArray(result.warnings) && result.warnings.length ? ` ${result.warnings[0]}` : ''
        push(`Imported ${result.imported} layer(s), refreshed ${result.refreshed || 0}, skipped ${result.skipped}${groupNote}.${failNote}${warning}`, failed.length || warning ? 'warning' : 'success')
        setDiscover((current) => {
          if (!current) return current
          const imported = new Set(selectedNames)
          return {
            ...current,
            layers: (current.layers || []).map((row) => imported.has(row.name) ? { ...row, inApp: true } : row),
          }
        })
      } else {
        const result = await post('/map/gs/import-layergroups', {
          gisServerId: Number(serverId),
          groups: selectedNames.map((name) => ({
            gsName: name,
            transparent: selected[name]?.transparent !== false,
            active: selected[name]?.active !== false,
            defaultVisible: visibleFor(name),
            baseLayer: Boolean(selected[name]?.baseLayer),
          })),
        })
        const refreshedNote = result.refreshed ? `, refreshed ${result.refreshed} already in the app` : ''
        push(`Imported ${result.imported} group(s)${refreshedNote}.`, 'success')
        setDiscover((current) => {
          if (!current) return current
          const imported = new Set(selectedNames)
          return {
            ...current,
            layerGroups: (current.layerGroups || []).map((row) => imported.has(row.name) ? { ...row, inApp: true } : row),
          }
        })
      }
      setSelected({})
      await refreshSession().catch(() => {})
    } catch (error) {
      push(error?.message || 'Import failed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ExerciseLayout
      actions={
        <CreateAction label={busy ? 'Importing…' : 'Import selected'} onClick={importSelected} disabled={busy || !selectedNames.length} />
      }
    >
      <Stack spacing={1.25} sx={{ minHeight: 0 }}>
        {busy ? <LinearProgress /> : null}
        <Box sx={{ position: 'sticky', top: 0, zIndex: 3, bgcolor: 'background.paper', pt: 0.25 }}>
          <Stack spacing={1}>
            <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <SearchSelect
                size="small"
                label="GIS server"
                value={serverId}
                onChange={setServerId}
                options={servers}
                getOptionLabel={(item) => item.name || item.code}
                getOptionValue={(item) => item.id}
                fullWidth={false}
                sx={IMPORT_TOOL_FIELD_SX}
              />
              <TextField
                size="small"
                label="Search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                sx={IMPORT_TOOL_FIELD_SX}
              />
              <IconAction label="Refresh" icon={<RefreshOutlinedIcon fontSize="small" />} onClick={refresh} disabled={busy} />
            </Stack>
            <PagedTabBar
              tabs={[
                { id: 0, label: `Layers (${discover?.layers?.length || 0})` },
                { id: 1, label: `Layer groups (${discover?.layerGroups?.length || 0})` },
              ]}
              value={tab}
              onChange={(value) => { setTab(value); setSelected({}); setSearch(''); setPage(0) }}
            />
            <SelectionBar
              sticky={false}
              checked={allFiltered}
              indeterminate={someFiltered}
              onToggle={toggleFiltered}
              disabled={!filteredNames.length}
              selectLabel={query ? 'Select all matches' : 'Select all'}
              summary={`${selectedNames.length} selected${query ? ` · ${filteredRows.length} of ${allRows.length} match` : ''}`}
              actions={(
                <>
                  <IconAction
                    label="Edit selected"
                    icon={<EditOutlinedIcon fontSize="small" />}
                    disabled={!selectedNames.length || busy}
                    onClick={() => {
                      setImportEdit({ group: '', transparent: '', active: '', defaultVisible: '', baseLayer: '' })
                      setImportEditOpen(true)
                    }}
                  />
                  <IconAction
                    label="Clear selection"
                    icon={<CloseIcon fontSize="small" />}
                    disabled={!selectedNames.length || busy}
                    onClick={() => setSelected({})}
                  />
                </>
              )}
            />
          </Stack>
        </Box>

        {!discover ? <LoadingState label="Discovering" /> : (
          <Stack spacing={0.75}>
            {pageRows.map((row) => {
              const name = row.name
              const checked = Boolean(selected[name])
              const props = selected[name] || DEFAULT_IMPORT_PROPS
              return (
                <Box
                  key={name}
                  sx={{
                    px: 1,
                    border: 1,
                    borderColor: checked ? 'primary.main' : 'divider',
                    borderRadius: 1.5,
                    bgcolor: 'background.paper',
                  }}
                >
                  <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', height: 40, cursor: 'pointer' }} onClick={() => toggle(name)}>
                    <Checkbox
                      size="small"
                      checked={checked}
                      onClick={(event) => event.stopPropagation()}
                      onChange={() => toggle(name)}
                      inputProps={{ 'aria-label': `Select ${name}` }}
                    />
                    <Typography variant="subtitle2" noWrap title={name} sx={{ flex: 1, minWidth: 0, fontWeight: 600, lineHeight: 1 }}>
                      {name}
                    </Typography>
                    {row.inApp ? <Chip size="small" variant="outlined" color="success" label="In app" sx={{ height: 22, fontSize: '0.72rem' }} /> : null}
                  </Stack>
                  {checked ? (
                    <Stack spacing={1} sx={{ pl: 4.5, pb: 1 }}>
                      {tab === 0 ? (
                        <GroupCombo
                          value={selected[name]?.group || ''}
                          onChange={(group) => patchSelected(name, { group })}
                          options={appGroups}
                          label="Add to group"
                          sx={{ width: '100%', maxWidth: '100%' }}
                        />
                      ) : null}
                      <ImportPropToggles
                        value={props}
                        onChange={(next) => patchSelected(name, {
                          ...next,
                          visibilityChosen: next.defaultVisible !== props.defaultVisible ? true : props.visibilityChosen,
                        })}
                      />
                    </Stack>
                  ) : null}
                </Box>
              )
            })}
            {!pageRows.length ? (
              <Box sx={{ py: 4, textAlign: 'center', border: 1, borderColor: 'divider', borderStyle: 'dashed', borderRadius: 1.5 }}>
                <Typography variant="body2" color="text.secondary">{query ? 'No matches for this search.' : 'Nothing to import.'}</Typography>
              </Box>
            ) : null}
            {pageCount > 1 ? (
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', pt: 1 }}>
                <Button size="small" disabled={safePage <= 0} onClick={() => setPage(safePage - 1)}>Previous</Button>
                <Typography variant="body2" color="text.secondary">
                  Page {safePage + 1} of {pageCount}
                </Typography>
                <Button size="small" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>Next</Button>
              </Stack>
            ) : null}
          </Stack>
        )}
      </Stack>
      <Dialog open={importEditOpen} onClose={() => setImportEditOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Edit {selectedNames.length} selected</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            {tab === 0 ? (
              <GroupCombo
                value={importEdit.group}
                onChange={(group) => setImportEdit((current) => ({ ...current, group }))}
                options={appGroups}
                label="Group"
                sx={{ width: '100%', maxWidth: 'none' }}
              />
            ) : null}
            {DISPLAY_FLAGS.map(([name, label]) => (
              <TextField
                key={name}
                select
                size="small"
                label={label}
                value={importEdit[name]}
                onChange={(event) => setImportEdit((current) => ({ ...current, [name]: event.target.value }))}
              >
                <MenuItem value="">No Change</MenuItem>
                <MenuItem value="true">On</MenuItem>
                <MenuItem value="false">Off</MenuItem>
              </TextField>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setImportEditOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={applyImportEdit}>Apply</Button>
        </DialogActions>
      </Dialog>
    </ExerciseLayout>
  )
}

/** Groups are managed from Map Layers — no separate tab. */
export function MapLayerGroupsPage() {
  return <Navigate to="/map/layers" replace />
}

export function MapLayerGroupEditorPage() {
  const { id } = useParams()
  const isNew = id === 'new' || !id
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const refreshSession = useSessionStore((state) => state.refresh)
  const servers = useServers()
  const [layers, setLayers] = useState(EMPTY_LIST)
  const [form, setForm] = useState({
    gisServerId: '', code: '', label: '', sortOrder: '',
    defaultVisible: true, active: true, transparent: true, baseLayer: false,
    sideIds: '',
    members: [],
  })
  const [codeTouched, setCodeTouched] = useState(!isNew)
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [adding, setAdding] = useState(EMPTY_LIST)
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(isNew)
  const [missing, setMissing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    get('/map/layers').then((rows) => setLayers(rows || EMPTY_LIST)).catch(() => setLayers(EMPTY_LIST))
  }, [])

  useEffect(() => {
    if (isNew) {
      const preferred = servers.find((server) => server.defaultServer) || servers[0]
      if (preferred) setForm((current) => (current.gisServerId ? current : { ...current, gisServerId: String(preferred.id) }))
      setReady(true)
      return
    }
    let live = true
    setReady(false)
    get('/map/layer-groups').then((rows) => {
      if (!live) return
      const found = (rows || []).find((row) => String(row.id) === String(id))
      if (!found) {
        setMissing(true)
        setReady(true)
        return
      }
      setForm({
        gisServerId: String(found.gisServerId),
        code: found.code,
        label: found.label,
        sortOrder: found.sortOrder ?? '',
        defaultVisible: Boolean(found.defaultVisible),
        active: found.active !== false,
        transparent: found.transparent !== false,
        baseLayer: Boolean(found.baseLayer),
        sideIds: found.sideIds || '',
        members: [...(found.members || [])]
          .sort((left, right) => (right.sortOrder ?? 0) - (left.sortOrder ?? 0))
          .map((member) => ({
            mapLayerId: member.mapLayerId,
            styleName: member.styleName || '',
          })),
      })
      setReady(true)
    }).catch(() => {
      if (!live) return
      setMissing(true)
      setReady(true)
    })
    return () => { live = false }
  }, [id, isNew, servers])

  const layerById = useMemo(() => new Map(layers.map((layer) => [Number(layer.id), layer])), [layers])

  /** Top-first, base layers last: the same order Map Layers and the map use. */
  const rows = useMemo(() => {
    const placed = form.members
      .map((member) => {
        const layer = layerById.get(Number(member.mapLayerId))
        return { ...member, layer, label: layer?.label || layer?.code || `Layer ${member.mapLayerId}`, base: Boolean(layer?.baseLayer) }
      })
    return [...placed.filter((row) => !row.base), ...placed.filter((row) => row.base)]
  }, [form.members, layerById])

  const available = useMemo(() => {
    const taken = new Set(form.members.map((member) => Number(member.mapLayerId)))
    return layers
      .filter((layer) => String(layer.gisServerId) === String(form.gisServerId) && !taken.has(Number(layer.id)))
      .sort((left, right) => String(left.label || left.code).localeCompare(String(right.label || right.code), undefined, { numeric: true, sensitivity: 'base' }))
  }, [layers, form.members, form.gisServerId])

  const change = (name, value) => {
    setErrors((current) => (current[name] ? { ...current, [name]: undefined } : current))
    setForm((current) => {
      const next = { ...current, [name]: value }
      if (name === 'label' && !codeTouched) next.code = slugCode(value)
      return next
    })
  }

  const changeServer = (value) => {
    const kept = form.members.filter((member) => String(layerById.get(Number(member.mapLayerId))?.gisServerId) === String(value))
    const dropped = form.members.length - kept.length
    setForm((current) => ({ ...current, gisServerId: value, members: kept }))
    setAdding(EMPTY_LIST)
    if (dropped) push(`${dropped} layer${dropped === 1 ? '' : 's'} from the other server ${dropped === 1 ? 'was' : 'were'} taken out of this group.`, 'warning')
  }

  const save = async () => {
    const problems = {}
    if (!form.gisServerId) problems.gisServerId = 'GIS Server Is Required.'
    if (!String(form.label || '').trim()) problems.label = 'Name Is Required.'
    if (!String(form.code || '').trim()) problems.code = 'Code Is Required.'
    const order = toNumber(form.sortOrder)
    if (form.sortOrder !== '' && form.sortOrder != null && order == null) problems.sortOrder = 'Enter A Whole Number.'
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
        gisServerId: Number(form.gisServerId),
        code: form.code.trim(),
        label: form.label.trim(),
        sortOrder: order,
        defaultVisible: Boolean(form.defaultVisible),
        active: Boolean(form.active),
        transparent: Boolean(form.transparent),
        baseLayer: Boolean(form.baseLayer),
        sideIds: String(form.sideIds || '').trim() || null,
        members: rows.map((row, index) => ({
          mapLayerId: Number(row.mapLayerId),
          sortOrder: (rows.length - index) * 10,
          styleName: row.styleName || null,
        })),
      }
      if (isNew) await post('/map/layer-groups', body)
      else await put(`/map/layer-groups/${id}`, body)
      push('Group saved.', 'success')
      await refreshSession().catch(() => {})
      navigate('/map/layers')
    } catch (error) {
      setErrors(error?.fieldErrors || {})
      setMessage(error?.message || 'The group could not be saved.')
      push(error?.message || 'The group could not be saved.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await del(`/map/layer-groups/${id}`)
      push('Group deleted.', 'success')
      await refreshSession().catch(() => {})
      navigate('/map/layers', { replace: true })
    } catch (error) {
      push(error?.message || 'The group could not be deleted.', 'error')
      setConfirmDelete(false)
    } finally {
      setBusy(false)
    }
  }

  const moveMember = (index, delta) => {
    const next = moveRow(rows, index, delta)
    if (!next) return
    setForm((current) => ({ ...current, members: next.map(({ mapLayerId, styleName }) => ({ mapLayerId, styleName })) }))
  }

  const removeMember = (layerId) => {
    setForm((current) => ({ ...current, members: current.members.filter((member) => Number(member.mapLayerId) !== Number(layerId)) }))
  }

  /** Added layers go on top, in the order they were picked, as they do everywhere else. */
  const addMembers = () => {
    if (!adding.length) return
    setForm((current) => ({
      ...current,
      members: [...adding.map((layer) => ({ mapLayerId: Number(layer.id), styleName: '' })), ...current.members],
    }))
    setAdding(EMPTY_LIST)
  }

  if (!ready) {
    return (
      <ExerciseLayout>
        <LoadingState label="Opening group" />
      </ExerciseLayout>
    )
  }

  if (missing) {
    return (
      <ExerciseLayout>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">This group is no longer available.</Typography>
          <IconAction label="Back" icon={<ArrowBackIcon fontSize="small" />} onClick={() => navigate('/map/layers')} />
        </Stack>
      </ExerciseLayout>
    )
  }

  return (
    <ExerciseLayout>
      <Stack spacing={2}>
        {message ? <Alert severity="error">{message}</Alert> : null}
        <StickyBack title={formModeTitle('Layer Group', isNew)} onClick={() => navigate('/map/layers')} disabled={busy} />
        <Box>
          <SectionLabel>Group</SectionLabel>
          <Stack spacing={1.5}>
            <SearchSelect
              size="small"
              required
              label="GIS Server"
              value={form.gisServerId}
              onChange={changeServer}
              options={servers}
              error={Boolean(errors.gisServerId)}
              helperText={errors.gisServerId || undefined}
              getOptionLabel={(item) => item.name || item.code}
              getOptionValue={(item) => item.id}
            />
            <FormRow>
              <Field name="label" label="Label" required form={form} errors={errors} onChange={change} />
              <Field
                name="code"
                label="Code"
                required
                form={form}
                errors={errors}
                onChange={(name, value) => { setCodeTouched(true); change(name, value) }}
              />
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
              <SideMultiSelect
                value={form.sideIds}
                onChange={(ids) => change('sideIds', ids)}
                error={errors.sideIds}
                helperText={errors.sideIds}
              />
            </FormRow>
          </Stack>
        </Box>
        <Box>
          <SectionLabel>Display</SectionLabel>
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
            {DISPLAY_FLAGS.map(([name, label]) => (
              <Flag key={name} name={name} label={label} form={form} onChange={change} />
            ))}
          </Stack>
        </Box>
        <Box>
          <SectionLabel>Layers in this group ({rows.length})</SectionLabel>
          <Stack spacing={1}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
              <Autocomplete
                multiple
                size="small"
                options={available}
                value={adding}
                onChange={(_, next) => setAdding(next)}
                getOptionLabel={(layer) => layer.label || layer.code}
                isOptionEqualToValue={(option, value) => option.id === value.id}
                renderOption={(props, layer) => {
                  const { key, ...rest } = props
                  return (
                    <li key={key} {...rest}>
                      <Stack sx={{ minWidth: 0 }}>
                        <Typography variant="body2" noWrap>{layer.label || layer.code}</Typography>
                        <Typography variant="caption" color="text.secondary" noWrap>{layer.wmsLayers}</Typography>
                      </Stack>
                    </li>
                  )
                }}
                noOptionsText={form.gisServerId ? 'Every layer on this server is already in the group.' : 'No GIS server'}
                disabled={!form.gisServerId}
                renderInput={(params) => <TextField {...params} label="Add Layers" placeholder={adding.length ? '' : 'Search Layers'} />}
                sx={{ flex: 1, minWidth: 0 }}
              />
              <Button variant="outlined" onClick={addMembers} disabled={!adding.length} sx={{ height: 40, flexShrink: 0 }}>
                Add
              </Button>
            </Stack>
            {!rows.length ? (
              <Box sx={{ py: 3, textAlign: 'center', border: 1, borderColor: 'divider', borderStyle: 'dashed', borderRadius: 1.5 }}>
                <Typography variant="body2" color="text.secondary">No layers in this group yet.</Typography>
              </Box>
            ) : (
              <Stack spacing={0.75}>
                {rows.map((row, index) => (
                  <EntityCard
                    key={row.mapLayerId}
                    title={row.label}
                    meta={row.layer?.wmsLayers || 'This layer no longer exists.'}
                    chip={row.base ? <Chip size="small" variant="outlined" color="info" label="Base" sx={{ height: 22, fontSize: '0.72rem' }} /> : undefined}
                    actions={(
                      <>
                        <IconAction label="Move up" icon={<ArrowUpwardIcon fontSize="small" />} disabled={!canMove(rows, index, -1)} onClick={() => moveMember(index, -1)} />
                        <IconAction label="Move down" icon={<ArrowDownwardIcon fontSize="small" />} disabled={!canMove(rows, index, 1)} onClick={() => moveMember(index, 1)} />
                        <IconAction label="Remove from group" icon={<CloseIcon fontSize="small" />} onClick={() => removeMember(row.mapLayerId)} />
                      </>
                    )}
                  />
                ))}
              </Stack>
            )}
          </Stack>
        </Box>
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          <IconAction label={busy ? 'Saving…' : isNew ? 'Create Group' : 'Save Group'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy} onClick={save} />
          {!isNew ? (
            <IconAction
              label="Delete"
              icon={<DeleteOutlinedIcon fontSize="small" />}
              color="error"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
            />
          ) : null}
        </Stack>
        <ConfirmDialog
          open={confirmDelete}
          title="Delete This Group?"
          message="Delete this group? Layers in it are not deleted."
          confirmLabel="Delete"
          busy={busy}
          onClose={() => { if (!busy) setConfirmDelete(false) }}
          onConfirm={remove}
        />
      </Stack>
    </ExerciseLayout>
  )
}

export function MapStylesPage() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const servers = useServers()
  const [serverId, setServerId] = useState('')
  const [styles, setStyles] = useState(EMPTY_LIST)
  const [name, setName] = useState('')
  const [sldXml, setSldXml] = useState('')
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (!serverId && servers.length) setServerId(String((servers.find((item) => item.defaultServer) || servers[0]).id))
  }, [servers, serverId])

  const load = useCallback(async () => {
    if (!serverId) return
    try {
      setStyles(await get('/map/styles', { gisServerId: serverId }) || EMPTY_LIST)
    } catch {
      setStyles(EMPTY_LIST)
    }
  }, [serverId])

  useEffect(() => { load() }, [load])

  const upload = async () => {
    const nextErrors = {}
    if (!serverId) nextErrors.serverId = 'GIS Server Is Required.'
    if (!name.trim()) nextErrors.name = 'Style Name Is Required.'
    if (!sldXml.trim()) nextErrors.sldXml = 'SLD XML Is Required.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) {
      push('Fix The Highlighted Fields Before Saving.', 'error')
      return
    }
    setBusy(true)
    try {
      await post('/map/styles', { gisServerId: Number(serverId), name, sldXml })
      push('Style uploaded.', 'success')
      setName('')
      setSldXml('')
      setErrors({})
      await load()
    } catch (error) {
      push(error?.message || 'Upload failed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ExerciseLayout>
      <Stack spacing={1.5}>
        {Object.keys(errors).length ? <Alert severity="error">Fix The Highlighted Fields Before Saving.</Alert> : null}
        <FormGrid columns={2}>
          <SearchSelect
            size="small"
            label="GIS Server"
            value={serverId}
            onChange={(next) => { setServerId(next); setErrors((current) => ({ ...current, serverId: undefined })) }}
            options={servers}
            getOptionLabel={(item) => item.name || item.code}
            getOptionValue={(item) => item.id}
            error={Boolean(errors.serverId)}
            helperText={errors.serverId}
          />
          <TextField size="small" label="Style Name" value={name} onChange={(event) => { setName(event.target.value); setErrors((current) => ({ ...current, name: undefined })) }} error={Boolean(errors.name)} helperText={errors.name} fullWidth />
        </FormGrid>
        <TextField size="small" label="SLD XML" value={sldXml} onChange={(event) => { setSldXml(event.target.value); setErrors((current) => ({ ...current, sldXml: undefined })) }} error={Boolean(errors.sldXml)} helperText={errors.sldXml} multiline minRows={8} fullWidth sx={{ width: '100%', maxWidth: 'none' }} />
        <Button variant="contained" disabled={busy} onClick={upload}>Upload SLD</Button>
        <Typography variant="overline">Uploaded Styles</Typography>
        {styles.map((style) => (
          <Typography key={style.id} variant="body2">{style.name} ({style.workspace})</Typography>
        ))}
      </Stack>
    </ExerciseLayout>
  )
}

const EMPTY_BBOX = {
  nativeMinx: '',
  nativeMiny: '',
  nativeMaxx: '',
  nativeMaxy: '',
  latMinx: '',
  latMiny: '',
  latMaxx: '',
  latMaxy: '',
}

const BBOX_FIELDS = [
  ['nativeMinx', 'Native min X'],
  ['nativeMiny', 'Native min Y'],
  ['nativeMaxx', 'Native max X'],
  ['nativeMaxy', 'Native max Y'],
  ['latMinx', 'Lat/lon min X'],
  ['latMiny', 'Lat/lon min Y'],
  ['latMaxx', 'Lat/lon max X'],
  ['latMaxy', 'Lat/lon max Y'],
]

function crsBoxes(crs) {
  const code = String(crs || '').trim().toUpperCase()
  if (code === 'EPSG:4326' || code === 'EPSG:4269') {
    return { nativeMinx: '-180', nativeMiny: '-90', nativeMaxx: '180', nativeMaxy: '90', latMinx: '-180', latMiny: '-90', latMaxx: '180', latMaxy: '90' }
  }
  if (code === 'EPSG:3857' || code === 'EPSG:900913') {
    const edge = '20037508.342789244'
    return { nativeMinx: `-${edge}`, nativeMiny: `-${edge}`, nativeMaxx: edge, nativeMaxy: edge, latMinx: '-180', latMiny: '-90', latMaxx: '180', latMaxy: '90' }
  }
  return null
}

function bboxFilled(value) {
  return BBOX_FIELDS.some(([key]) => String(value?.[key] ?? '').trim() !== '')
}

function bboxPayload(value) {
  const out = {}
  for (const [key] of BBOX_FIELDS) {
    const number = Number(value?.[key])
    if (!Number.isFinite(number)) return null
    out[key] = number
  }
  if (out.nativeMinx >= out.nativeMaxx || out.nativeMiny >= out.nativeMaxy || out.latMinx >= out.latMaxx || out.latMiny >= out.latMaxy) {
    return null
  }
  return out
}

function manualBoundsOk(policy, value, push) {
  if (policy !== 'MANUAL') return true
  if (bboxPayload(value)) return true
  push('Enter all eight bounding box numbers. Each min must be smaller than its max.', 'error')
  return false
}

function BBoxFields({ value, onChange, disabled }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: '1fr 1fr 1fr 1fr' }, gap: 1 }}>
      {BBOX_FIELDS.map(([key, label]) => (
        <TextField
          key={key}
          size="small"
          label={label}
          disabled={disabled}
          value={value?.[key] ?? ''}
          onChange={(event) => onChange({ ...value, [key]: event.target.value })}
        />
      ))}
    </Box>
  )
}
