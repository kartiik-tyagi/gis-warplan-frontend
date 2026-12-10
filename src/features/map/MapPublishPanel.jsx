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
  FormControlLabel,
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
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { CreateAction } from '../../shared/ui/CreateAction'
import { EntityCard } from '../../shared/ui/EntityCard'
import { IconAction } from '../../shared/ui/IconAction'
import { LoadingState } from '../../shared/ui/LoadingState'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { del, get, post, postForm, put } from '../../shared/api/http'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { useToastStore } from '../feedback/useToastStore'
import { useSessionStore } from '../session/useSessionStore'
import { PagedTabBar } from '../../shared/ui/PagedTabBar'
import { ExerciseLayout } from '../scenario/ExerciseLayout'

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
  defaultVisible: false,
  baseLayer: false,
}

const IMPORT_PAGE_SIZE = 40

/** Equal flex width for GIS server dropdown and Search — keep natural small-field height so labels float. */
const IMPORT_TOOL_FIELD_SX = {
  flex: '1 1 160px',
  minWidth: { xs: '100%', sm: 160 },
}

function ImportPropToggles({ value, onChange }) {
  const flags = [
    ['transparent', 'Transparent'],
    ['active', 'Active'],
    ['defaultVisible', 'Visible'],
    ['baseLayer', 'Base'],
  ]
  return (
    <Stack direction="row" spacing={0.25} useFlexGap flexWrap="wrap" alignItems="center">
      {flags.map(([key, label]) => (
        <FormControlLabel
          key={key}
          sx={{ mr: 0.5, ml: 0, '& .MuiFormControlLabel-label': { typography: 'caption' } }}
          control={
            <Checkbox
              size="small"
              sx={{ py: 0.25, px: 0.5 }}
              checked={Boolean(value?.[key])}
              onChange={(event) => onChange({ ...value, [key]: event.target.checked })}
            />
          }
          label={label}
        />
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
  const [syncGroups, setSyncGroups] = useState(false)
  const [defaultCrs, setDefaultCrs] = useState('EPSG:4326')
  const [bboxPolicy, setBboxPolicy] = useState('SKIP')
  const [bbox, setBbox] = useState(EMPTY_BBOX)
  const [items, setItems] = useState([])
  const [dryRun, setDryRun] = useState(null)
  const [job, setJob] = useState(null)
  const [busy, setBusy] = useState(false)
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
    if (!job?.id) return undefined
    if (['COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED'].includes(job.status)) return undefined
    const timer = setInterval(() => {
      get(`/map/publish/jobs/${job.id}`)
        .then((next) => setJob(next))
        .catch(() => {})
    }, 1500)
    return () => clearInterval(timer)
  }, [job?.id, job?.status])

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
        syncGroups,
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
          title: item.title || item.targetLayerName,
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
        syncGroups,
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
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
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
                  fullWidth={false}
                  sx={{ width: { xs: '100%', sm: 260 } }}
                />
                <Button variant="outlined" component="label" startIcon={<CloudUploadOutlinedIcon />}>
                  Add files
                  <input hidden multiple type="file" accept=".zip,.geojson,.json,.tif,.tiff,.dt0,.dt1,.dt2,.dted" onChange={(event) => onFiles(event.target.files)} />
                </Button>
                <Typography variant="caption" color="text.secondary">
                  Allowed types: ZIP, GeoJSON, JSON, TIF, TIFF, DT0, DT1, DT2, DTED. Max size: 100 MB per file.
                </Typography>
                <Typography variant="body2" color="text.secondary">{items.length} file(s) selected</Typography>
                <Button variant="contained" disabled={!items.length || !serverId} onClick={() => setStep(1)}>Next</Button>
              </Stack>
            ) : null}

            {step === 1 ? (
              <Stack spacing={1.25}>
                {items.map((item, index) => (
                  <Stack key={item.clientKey} direction={{ xs: 'column', md: 'row' }} spacing={1} alignItems={{ md: 'center' }}>
                    <TextField size="small" label="File" value={item.fileName} disabled sx={{ flex: 1, minWidth: 0 }} />
                    <TextField size="small" label="Type" value={item.sourceType} disabled sx={{ width: 120, flexShrink: 0 }} />
                    <TextField
                      size="small"
                      label="Layer name"
                      value={item.targetLayerName}
                      onChange={(event) => {
                        const next = [...items]
                        next[index] = { ...item, targetLayerName: event.target.value }
                        setItems(next)
                      }}
                      sx={{ width: { xs: '100%', md: 200 }, flexShrink: 0 }}
                    />
                  </Stack>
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
                  <Stack key={item.clientKey} direction="row" spacing={1} alignItems="center">
                    <TextField size="small" label="Layer" value={item.targetLayerName} disabled sx={{ flex: 1, minWidth: 0 }} />
                    <TextField
                      size="small"
                      label="Group"
                      value={item.groupCode}
                      onChange={(event) => {
                        const next = [...items]
                        next[index] = { ...item, groupCode: event.target.value.trim() }
                        setItems(next)
                      }}
                      sx={{ width: 148, flexShrink: 0 }}
                    />
                  </Stack>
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
                <TextField select size="small" label="Overwrite policy" value={policy} onChange={(event) => setPolicy(event.target.value)}>
                  <MenuItem value="SKIP">Skip existing</MenuItem>
                  <MenuItem value="RENAME">Rename</MenuItem>
                  <MenuItem value="OVERWRITE">Overwrite</MenuItem>
                </TextField>
                <TextField size="small" label="Default CRS" value={defaultCrs} onChange={(event) => setDefaultCrs(event.target.value)} />
                <TextField select size="small" label="Bounding boxes" value={bboxPolicy} onChange={(event) => {
                  const next = event.target.value
                  if (next === 'MANUAL') {
                    setBbox((current) => (bboxFilled(current) ? current : (crsBoxes(defaultCrs) || current)))
                  }
                  setBboxPolicy(next)
                }}>
                  <MenuItem value="SKIP">Skip</MenuItem>
                  <MenuItem value="DATA">From data</MenuItem>
                  <MenuItem value="CRS">From CRS bounds</MenuItem>
                  <MenuItem value="MANUAL">Enter values</MenuItem>
                </TextField>
                {bboxPolicy === 'MANUAL' || (bboxPolicy === 'CRS' && crsBoxes(defaultCrs)) ? (
                  <BBoxFields
                    value={bboxPolicy === 'CRS' ? crsBoxes(defaultCrs) : bbox}
                    disabled={bboxPolicy === 'CRS'}
                    onChange={setBbox}
                  />
                ) : null}
                <FormControlLabel
                  control={<Checkbox size="small" checked={syncGroups} onChange={(event) => setSyncGroups(event.target.checked)} />}
                  label="Create groups on GeoServer"
                />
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
                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                  {!['COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED'].includes(job.status) ? (
                    <Button color="warning" onClick={cancelJob}>Cancel</Button>
                  ) : null}
                  {job.failedItems > 0 ? <Button onClick={retryFailed}>Retry failed</Button> : null}
                  <Button variant="contained" onClick={done}>Done — open map</Button>
                  <Button onClick={() => navigate('/map/layers')}>Map Layers</Button>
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
              fullWidth={false}
              sx={{ width: { xs: '100%', sm: 260 } }}
            />
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              {['host', 'port', 'database', 'schema', 'username', 'password', 'storeName'].map((name) => (
                <TextField
                  key={name}
                  size="small"
                  type={name === 'password' ? 'password' : 'text'}
                  label={name}
                  value={postgis[name]}
                  onChange={(event) => setPostgis((current) => ({ ...current, [name]: event.target.value }))}
                  sx={{ width: name === 'port' ? 96 : name === 'host' || name === 'database' ? 180 : 148 }}
                />
              ))}
            </Stack>
            <TextField
              size="small"
              label="Tables"
              value={postgis.tables}
              onChange={(event) => setPostgis((current) => ({ ...current, tables: event.target.value }))}
              multiline
              minRows={3}
              sx={{ maxWidth: 520 }}
            />
            <TextField size="small" label="Workspace" value={workspace} onChange={(event) => setWorkspace(event.target.value)} sx={{ width: 160 }} />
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

  useEffect(() => {
    let live = true
    const pull = () => get(`/map/publish/jobs/${id}`).then((row) => { if (live) setJob(row) }).catch((error) => push(error?.message || 'Job missing.', 'error'))
    pull()
    const timer = setInterval(pull, 1500)
    return () => { live = false; clearInterval(timer) }
  }, [id, push])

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
      sx={[{ width: 148, minWidth: 120, maxWidth: 180, flexShrink: 0 }, sx]}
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

  const allRows = tab === 0 ? (discover?.layers || []) : (discover?.layerGroups || [])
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
          if (!next[name]) next[name] = { group: '', ...DEFAULT_IMPORT_PROPS }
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
      else next[name] = { group: '', ...DEFAULT_IMPORT_PROPS }
      return next
    })
  }

  const patchSelected = (name, patch) => {
    setSelected((current) => {
      if (!current[name]) {
        return { ...current, [name]: { group: '', ...DEFAULT_IMPORT_PROPS, ...patch } }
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
        }
        next[name] = row
      }
      return next
    })
    setImportEditOpen(false)
    push(`Updated ${selectedNames.length} selected layer(s). Import when you are ready.`, 'success')
  }

  const importSelected = async () => {
    if (!selectedNames.length) return
    setBusy(true)
    try {
      if (tab === 0) {
        const result = await post('/map/gs/import-layers', {
          gisServerId: Number(serverId),
          syncGroupsToGeoServer: false,
          layers: selectedNames.map((name) => ({
            wmsLayers: name,
            groupCode: selected[name]?.group?.trim() || null,
            transparent: selected[name]?.transparent !== false,
            active: selected[name]?.active !== false,
            defaultVisible: selected[name]?.defaultVisible === true,
            baseLayer: Boolean(selected[name]?.baseLayer),
          })),
        })
        const groupNote = result.groupsUpdated ? `, ${result.groupsUpdated} group(s) updated` : ''
        const warning = Array.isArray(result.warnings) && result.warnings.length ? ` ${result.warnings[0]}` : ''
        push(`Imported ${result.imported} layer(s), skipped ${result.skipped}${groupNote}.${warning}`, warning ? 'warning' : 'success')
      } else {
        const result = await post('/map/gs/import-layergroups', {
          gisServerId: Number(serverId),
          groups: selectedNames.map((name) => ({
            gsName: name,
            transparent: selected[name]?.transparent !== false,
            active: selected[name]?.active !== false,
            defaultVisible: selected[name]?.defaultVisible !== false,
            baseLayer: Boolean(selected[name]?.baseLayer),
          })),
        })
        push(`Imported ${result.imported} group(s), skipped ${result.skipped}.`, 'success')
      }
      await refresh()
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
        <CreateAction label="Import selected" onClick={importSelected} disabled={busy || !selectedNames.length} />
      }
    >
      <Stack spacing={1.25} sx={{ minHeight: 0 }}>
        <Box
          sx={{
            position: 'sticky',
            top: 0,
            zIndex: 3,
            bgcolor: 'background.paper',
            borderBottom: 1,
            borderColor: 'divider',
            pb: 1,
            pt: 0.25,
          }}
        >
          <Stack spacing={1}>
            <Stack
              direction="row"
              spacing={1}
              useFlexGap
              flexWrap="wrap"
              alignItems="center"
            >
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
              <FormControlLabel
                control={<Checkbox size="small" checked={allFiltered} indeterminate={someFiltered} onChange={toggleFiltered} disabled={!filteredNames.length} />}
                label="Select all"
                sx={{ mr: 0 }}
              />
              {tab === 0 ? (
                <IconAction
                  label="Edit selected"
                  icon={<EditOutlinedIcon fontSize="small" />}
                  disabled={!selectedNames.length || busy}
                  onClick={() => setImportEditOpen(true)}
                />
              ) : null}
              <Chip size="small" variant="outlined" label={`${selectedNames.length} selected`} sx={{ flexShrink: 0 }} />
              <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0, ml: { xs: 0, md: 'auto' } }}>
                {filteredRows.length} of {allRows.length}
              </Typography>
            </Stack>
            <PagedTabBar
              tabs={[
                { id: 0, label: `Layers (${discover?.layers?.length || 0})` },
                { id: 1, label: `Layer groups (${discover?.layerGroups?.length || 0})` },
              ]}
              value={tab}
              onChange={(value) => { setTab(value); setSelected({}); setSearch(''); setPage(0) }}
            />
          </Stack>
        </Box>

        {!discover ? <LoadingState label="Discovering" /> : (
          <Stack spacing={0.5}>
            {pageRows.map((row) => {
              const name = row.name
              const checked = Boolean(selected[name])
              const props = selected[name] || DEFAULT_IMPORT_PROPS
              return (
                <Box
                  key={name}
                  sx={{
                    px: 1,
                    py: 0.5,
                    border: 1,
                    borderColor: 'divider',
                    borderRadius: 1,
                    bgcolor: checked ? 'action.selected' : 'transparent',
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Checkbox
                      size="small"
                      checked={checked}
                      onChange={() => toggle(name)}
                      sx={{ p: 0.5 }}
                      inputProps={{ 'aria-label': `Select ${name}` }}
                    />
                    <Typography variant="body2" noWrap title={name} sx={{ flex: 1, minWidth: 0 }}>
                      {name}{row.inApp ? ' · in app' : ''}
                    </Typography>
                    {tab === 0 ? (
                      <GroupCombo
                        value={selected[name]?.group || ''}
                        onChange={(group) => patchSelected(name, { group })}
                        options={appGroups}
                        disabled={!checked}
                      />
                    ) : null}
                  </Stack>
                  {checked ? (
                    <Box sx={{ pl: 4.5, pt: 0.25 }}>
                      <ImportPropToggles
                        value={props}
                        onChange={(next) => patchSelected(name, next)}
                      />
                    </Box>
                  ) : null}
                </Box>
              )
            })}
            {!pageRows.length ? (
              <Typography color="text.secondary">{query ? 'No matches for this search.' : 'Nothing to import.'}</Typography>
            ) : null}
            <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" sx={{ pt: 1 }}>
              <Button size="small" disabled={safePage <= 0} onClick={() => setPage(safePage - 1)}>Previous</Button>
              <Typography variant="body2">
                Page {safePage + 1} / {pageCount}
              </Typography>
              <Button size="small" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>Next</Button>
            </Stack>
          </Stack>
        )}
      </Stack>
      <Dialog open={importEditOpen} onClose={() => setImportEditOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Edit {selectedNames.length} selected</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <GroupCombo
              value={importEdit.group}
              onChange={(group) => setImportEdit((current) => ({ ...current, group }))}
              options={appGroups}
              label="Group"
              sx={{ width: '100%', maxWidth: 'none' }}
            />
            {[
              ['transparent', 'Transparent'],
              ['active', 'Active'],
              ['defaultVisible', 'Visible'],
              ['baseLayer', 'Base'],
            ].map(([name, label]) => (
              <TextField
                key={name}
                select
                size="small"
                label={label}
                value={importEdit[name]}
                onChange={(event) => setImportEdit((current) => ({ ...current, [name]: event.target.value }))}
              >
                <MenuItem value="">—</MenuItem>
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
    gisServerId: '', code: '', label: '', gsLayerGroupName: '', sortOrder: 100,
    defaultVisible: false, active: true, transparent: true, baseLayer: false,
    syncToGeoServer: false, members: [],
  })
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(isNew)
  const [missing, setMissing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    get('/map/layers').then((rows) => setLayers(rows || EMPTY_LIST)).catch(() => setLayers(EMPTY_LIST))
  }, [])

  useEffect(() => {
    if (isNew) {
      if (servers[0]) setForm((current) => ({ ...current, gisServerId: String(servers[0].id) }))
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
        gsLayerGroupName: found.gsLayerGroupName || '',
        sortOrder: found.sortOrder ?? 100,
        defaultVisible: Boolean(found.defaultVisible),
        active: found.active !== false,
        transparent: found.transparent !== false,
        baseLayer: Boolean(found.baseLayer),
        syncToGeoServer: false,
        members: (found.members || []).map((member) => ({
          mapLayerId: member.mapLayerId,
          sortOrder: member.sortOrder,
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

  const save = async () => {
    setBusy(true)
    try {
      const body = {
        ...form,
        gisServerId: Number(form.gisServerId),
        sortOrder: Number(form.sortOrder) || 100,
        members: form.members,
      }
      if (isNew) await post('/map/layer-groups', body)
      else await put(`/map/layer-groups/${id}`, body)
      push('Group saved.', 'success')
      await refreshSession().catch(() => {})
      navigate('/map/layers')
    } catch (error) {
      push(error?.message || 'Could not save group.', 'error')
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
    setForm((current) => {
      const next = [...current.members]
      const target = index + delta
      if (target < 0 || target >= next.length) return current
      const [row] = next.splice(index, 1)
      next.splice(target, 0, row)
      return {
        ...current,
        members: next.map((member, memberIndex) => ({ ...member, sortOrder: (memberIndex + 1) * 10 })),
      }
    })
  }

  const toggleMember = (layerId) => {
    setForm((current) => {
      const exists = current.members.some((member) => Number(member.mapLayerId) === Number(layerId))
      if (exists) return { ...current, members: current.members.filter((member) => Number(member.mapLayerId) !== Number(layerId)) }
      return {
        ...current,
        members: [...current.members, { mapLayerId: Number(layerId), sortOrder: (current.members.length + 1) * 10, styleName: '' }],
      }
    })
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
      <Stack spacing={1.5}>
        <Box sx={{ position: 'sticky', top: 0, zIndex: 2, py: 0.5, bgcolor: 'background.paper' }}>
          <IconAction label="Back" icon={<ArrowBackIcon fontSize="small" />} onClick={() => navigate('/map/layers')} disabled={busy} />
        </Box>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <SearchSelect
            size="small"
            label="GIS server"
            value={form.gisServerId}
            onChange={(value) => setForm((current) => ({ ...current, gisServerId: value }))}
            options={servers}
            getOptionLabel={(item) => item.name || item.code}
            getOptionValue={(item) => item.id}
            fullWidth={false}
            sx={{ width: { xs: '100%', sm: 220 }, flexShrink: 0 }}
          />
          <TextField size="small" label="Code" value={form.code} onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))} sx={{ width: { xs: '100%', sm: 160 } }} />
          <TextField size="small" label="Label" value={form.label} onChange={(event) => setForm((current) => ({ ...current, label: event.target.value }))} sx={{ flex: 1, minWidth: 0 }} />
          <TextField size="small" type="number" label="Sort order" value={form.sortOrder} onChange={(event) => setForm((current) => ({ ...current, sortOrder: event.target.value }))} sx={{ width: { xs: '100%', sm: 140 } }} />
        </Stack>
        <TextField size="small" label="GeoServer name" value={form.gsLayerGroupName} onChange={(event) => setForm((current) => ({ ...current, gsLayerGroupName: event.target.value }))} sx={{ maxWidth: 420 }} />
        <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap">
          <FormControlLabel control={<Checkbox size="small" checked={form.defaultVisible} onChange={(event) => setForm((current) => ({ ...current, defaultVisible: event.target.checked }))} />} label="Visible" />
          <FormControlLabel control={<Checkbox size="small" checked={form.active} onChange={(event) => setForm((current) => ({ ...current, active: event.target.checked }))} />} label="Active" />
          <FormControlLabel control={<Checkbox size="small" checked={form.transparent} onChange={(event) => setForm((current) => ({ ...current, transparent: event.target.checked }))} />} label="Transparent" />
          <FormControlLabel control={<Checkbox size="small" checked={form.baseLayer} onChange={(event) => setForm((current) => ({ ...current, baseLayer: event.target.checked }))} />} label="Base" />
          <FormControlLabel control={<Checkbox size="small" checked={form.syncToGeoServer} onChange={(event) => setForm((current) => ({ ...current, syncToGeoServer: event.target.checked }))} />} label="Sync on save (creates or updates the GeoServer group)" />
        </Stack>
        <Typography variant="overline">Members</Typography>
        <Box sx={{ maxHeight: 320, overflow: 'auto', border: 1, borderColor: 'divider', borderRadius: 1, p: 1 }}>
          {form.members.map((member, index) => {
            const layer = layers.find((item) => Number(item.id) === Number(member.mapLayerId))
            if (!layer || String(layer.gisServerId) !== String(form.gisServerId)) return null
            return (
              <Stack key={member.mapLayerId} direction="row" spacing={0.5} alignItems="center">
                <Checkbox size="small" checked onChange={() => toggleMember(layer.id)} inputProps={{ 'aria-label': `Remove ${layer.label}` }} />
                <Typography variant="body2" noWrap sx={{ flex: 1 }}>{layer.label} ({layer.wmsLayers})</Typography>
                <IconAction label="Move up" icon={<ArrowUpwardIcon fontSize="small" />} disabled={index === 0} onClick={() => moveMember(index, -1)} />
                <IconAction label="Move down" icon={<ArrowDownwardIcon fontSize="small" />} disabled={index === form.members.length - 1} onClick={() => moveMember(index, 1)} />
              </Stack>
            )
          })}
          {layers.filter((layer) => String(layer.gisServerId) === String(form.gisServerId) && !form.members.some((member) => Number(member.mapLayerId) === Number(layer.id))).map((layer) => (
            <FormControlLabel
              key={layer.id}
              control={<Checkbox size="small" checked={false} onChange={() => toggleMember(layer.id)} />}
              label={`${layer.label} (${layer.wmsLayers})`}
            />
          ))}
        </Box>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          <IconAction label={busy ? 'Saving…' : isNew ? 'Create Group' : 'Save Group'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy || !form.code || !form.label} onClick={save} />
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
    setBusy(true)
    try {
      await post('/map/styles', { gisServerId: Number(serverId), name, sldXml })
      push('Style uploaded.', 'success')
      setName('')
      setSldXml('')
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
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
          <SearchSelect
            size="small"
            label="GIS server"
            value={serverId}
            onChange={setServerId}
            options={servers}
            getOptionLabel={(item) => item.name || item.code}
            getOptionValue={(item) => item.id}
            fullWidth={false}
            sx={{ width: { xs: '100%', sm: 220 }, flexShrink: 0 }}
          />
          <TextField size="small" label="Style name" value={name} onChange={(event) => setName(event.target.value)} sx={{ width: { xs: '100%', sm: 200 } }} />
        </Stack>
        <TextField size="small" label="SLD XML" value={sldXml} onChange={(event) => setSldXml(event.target.value)} multiline minRows={8} sx={{ maxWidth: 640 }} />
        <Button variant="contained" disabled={busy || !name.trim() || !sldXml.trim()} onClick={upload}>Upload SLD</Button>
        <Typography variant="overline">Uploaded styles</Typography>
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
