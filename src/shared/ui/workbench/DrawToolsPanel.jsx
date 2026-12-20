import { useEffect, useState } from 'react'
import {
  Box,
  Button,
  Collapse,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import ClearIcon from '@mui/icons-material/Clear'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import CropSquareOutlinedIcon from '@mui/icons-material/CropSquareOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import CircleOutlinedIcon from '@mui/icons-material/CircleOutlined'
import NearMeOutlinedIcon from '@mui/icons-material/NearMeOutlined'
import PentagonOutlinedIcon from '@mui/icons-material/PentagonOutlined'
import SquareFootOutlinedIcon from '@mui/icons-material/SquareFootOutlined'
import StraightenOutlinedIcon from '@mui/icons-material/StraightenOutlined'
import { get } from '../../api/http'
import { EMPTY_LIST } from '../../lib/empty'
import { titleCase } from '../../lib/titleCase'
import { useDirectoryStore } from '../../../features/directory/useDirectoryStore'
import { LocationFields } from '../../map/LocationFields'
import { SearchSelect } from '../SearchSelect'
import { FunctionalityCodes, hasFunctionality } from '../../auth/functionalityCodes'
import { isAdministrator } from '../../auth/sessionScope'
import { useSessionStore } from '../../../features/session/useSessionStore'
import { useToastStore } from '../../../features/feedback/useToastStore'
import {
  loadDemLayers,
  loadDeployCatalogues,
  loadViewDefaults,
  previewDeployCoverage,
} from '../../../features/deploy/deployApi'
import { useDeployPreviewStore } from '../../../features/deploy/useDeployPreviewStore'
import { LAND_ECHELONS, LAND_SHAPES, echelonById } from '../../../features/land/landDeployModel'
import { useLandDeployStore } from '../../../features/land/useLandDeployStore'

function EllipseIcon(props) {
  return <CircleOutlinedIcon {...props} sx={{ transform: 'scaleX(1.55)', ...(props.sx || {}) }} />
}

const POINTER_TOOLS = [
  { id: 'select', label: 'Select', icon: <NearMeOutlinedIcon fontSize="small" /> },
  { id: 'edit', label: 'Edit', icon: <EditOutlinedIcon fontSize="small" /> },
]

const MEASURE_TOOLS = [
  { id: 'measure-line', label: 'Distance', icon: <StraightenOutlinedIcon fontSize="small" /> },
  { id: 'measure-area', label: 'Area', icon: <SquareFootOutlinedIcon fontSize="small" /> },
]

const AIR_SHAPES = [
  { id: 'polygon', label: 'Polygon', icon: <PentagonOutlinedIcon fontSize="small" /> },
  { id: 'rectangle', label: 'Rectangle', icon: <CropSquareOutlinedIcon fontSize="small" /> },
  { id: 'circle', label: 'Circle', icon: <CircleOutlinedIcon fontSize="small" /> },
  { id: 'ellipse', label: 'Ellipse', icon: <EllipseIcon fontSize="small" /> },
]

const AREA_TYPES = [
  { id: 'NFZ', label: 'NFZ' },
  { id: 'WFZ', label: 'WFZ' },
]

const AIR_SHAPE_IDS = new Set(AIR_SHAPES.map((item) => item.id))

const LAND_SHAPE_ICONS = {
  ellipse: <EllipseIcon fontSize="small" />,
  circle: <CircleOutlinedIcon fontSize="small" />,
  line: <StraightenOutlinedIcon fontSize="small" />,
  ray: <StraightenOutlinedIcon fontSize="small" />,
}
const LAND_SHAPE_ITEMS = LAND_SHAPES.map((item) => ({ ...item, icon: LAND_SHAPE_ICONS[item.id] }))
const LAND_SHAPE_IDS = new Set(LAND_SHAPES.map((item) => item.id))

const DEPLOY_KINDS = [
  { id: 'radar', label: 'Radar' },
  { id: 'sagw', label: 'SAGW' },
]

const TOOL_GROUP_SX = {
  display: 'grid',
  width: '100%',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: 0.5,
  '& .MuiToggleButtonGroup-grouped': {
    border: '1px solid',
    borderColor: 'divider',
    borderRadius: '6px !important',
    m: 0,
    px: 0.75,
    py: 0.5,
    justifyContent: 'flex-start',
    gap: 0.5,
    textTransform: 'none',
    fontSize: 12,
    fontWeight: 600,
    minHeight: 32,
  },
  '& .MuiToggleButton-root.Mui-selected': {
    bgcolor: 'primary.main',
    color: 'primary.contrastText',
    borderColor: 'primary.main',
    '&:hover': { bgcolor: 'primary.dark' },
  },
}

function ToolGroup({ value, items, onChange }) {
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={value}
      onChange={(_, next) => {
        if (next) onChange(next)
      }}
      sx={TOOL_GROUP_SX}
    >
      {items.map((item) => (
        <ToggleButton key={item.id} value={item.id} aria-label={item.label}>
          {item.icon}
          <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {item.label}
          </Box>
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}

/** Compact accordion section for the drawing tools panel. */
function Section({ title, defaultOpen = true, children }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
      <Box
        component="button"
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        sx={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 0.25,
          px: 0.75,
          py: 0.35,
          minHeight: 32,
          border: 0,
          bgcolor: 'action.hover',
          color: 'text.primary',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <IconButton size="small" tabIndex={-1} component="span" sx={{ p: 0.15, color: 'text.secondary' }}>
          {open ? <ExpandMoreIcon sx={{ fontSize: 18 }} /> : <ChevronRightIcon sx={{ fontSize: 18 }} />}
        </IconButton>
        <Typography
          component="span"
          sx={{
            fontWeight: 700,
            fontSize: 12,
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
            lineHeight: 1.2,
          }}
        >
          {title}
        </Typography>
      </Box>
      <Collapse in={open} timeout="auto" unmountOnExit={false}>
        <Box sx={{ p: 0.75 }}>{children}</Box>
      </Collapse>
    </Box>
  )
}

export function DrawToolsPanel() {
  const tool = useDirectoryStore((state) => state.tool)
  const setTool = useDirectoryStore((state) => state.setTool)
  const setAirTool = useDirectoryStore((state) => state.setAirTool)
  const drawingFor = useDirectoryStore((state) => state.drawingFor)
  const airDraft = useDirectoryStore((state) => state.airDraft)
  const clearAirDraft = useDirectoryStore((state) => state.clearAirDraft)
  const setLandTool = useDirectoryStore((state) => state.setLandTool)
  const landDraft = useDirectoryStore((state) => state.landDraft)
  const clearLandDraft = useDirectoryStore((state) => state.clearLandDraft)
  const landDeployments = useLandDeployStore((state) => state.deployments)
  const addLandDeployment = useLandDeployStore((state) => state.add)
  const removeLandDeployment = useLandDeployStore((state) => state.remove)
  const [landSideId, setLandSideId] = useState('')
  const [landEchelonId, setLandEchelonId] = useState('')
  const measure = useDirectoryStore((state) => state.measure)
  const clearMeasureHold = useDirectoryStore((state) => state.clearMeasureHold)
  const measureDurationSec = useDirectoryStore((state) => state.measureDurationSec)
  const setMeasureDurationSec = useDirectoryStore((state) => state.setMeasureDurationSec)

  const [sides, setSides] = useState(EMPTY_LIST)
  const [sideId, setSideId] = useState('')
  const [areaName, setAreaName] = useState('')
  const [areaType, setAreaType] = useState('NFZ')
  const [latitude, setLatitude] = useState('')
  const [longitude, setLongitude] = useState('')
  const [saved, setSaved] = useState(EMPTY_LIST)
  const session = useSessionStore((state) => state.session)
  const canDeploy = hasFunctionality(session?.functionalities, FunctionalityCodes.DEPLOY_RADAR_SAGW)
  const admin = isAdministrator(session)
  const push = useToastStore((state) => state.push)
  const previewSites = useDeployPreviewStore((state) => state.sites)
  const addPreview = useDeployPreviewStore((state) => state.add)
  const removePreview = useDeployPreviewStore((state) => state.remove)
  const [deployKind, setDeployKind] = useState('radar')
  const [deploySideId, setDeploySideId] = useState('')
  const [catalogueId, setCatalogueId] = useState('')
  const [catalogues, setCatalogues] = useState({ radars: EMPTY_LIST, sagw: EMPTY_LIST })
  const [demLayerId, setDemLayerId] = useState('')
  const [demLayers, setDemLayers] = useState(EMPTY_LIST)
  const [deployLat, setDeployLat] = useState('')
  const [deployLon, setDeployLon] = useState('')
  const [deployBusy, setDeployBusy] = useState(false)

  useEffect(() => {
    let live = true
    get('/sides')
      .then((rows) => {
        if (!live) return
        setSides((Array.isArray(rows) ? rows : EMPTY_LIST).filter((side) => side.kind === 'side' || !side.kind))
      })
      .catch(() => {
        if (live) setSides(EMPTY_LIST)
      })
    return () => { live = false }
  }, [])

  useEffect(() => {
    if (!canDeploy) return undefined
    let live = true
    Promise.all([
      loadDemLayers().catch(() => EMPTY_LIST),
      loadViewDefaults().catch(() => null),
    ]).then(([layers, view]) => {
      if (!live) return
      const rows = Array.isArray(layers) ? layers : EMPTY_LIST
      setDemLayers(rows)
      const preferred = view?.elevationLayerId
      if (preferred && rows.some((row) => String(row.id) === String(preferred))) {
        setDemLayerId(String(preferred))
      } else if (rows[0]) {
        setDemLayerId(String(rows[0].id))
      }
    })
    return () => { live = false }
  }, [canDeploy])

  useEffect(() => {
    if (!admin && session?.me) {
      const own = session.me.administeredSideId || session.me.homeSideId
      if (own) setDeploySideId(String(own))
    }
  }, [admin, session])

  useEffect(() => {
    if (!canDeploy || !deploySideId) {
      setCatalogues({ radars: EMPTY_LIST, sagw: EMPTY_LIST })
      setCatalogueId('')
      return undefined
    }
    let live = true
    loadDeployCatalogues(deploySideId)
      .then((body) => {
        if (!live) return
        setCatalogues({
          radars: Array.isArray(body?.radars) ? body.radars : EMPTY_LIST,
          sagw: Array.isArray(body?.sagw) ? body.sagw : EMPTY_LIST,
        })
        setCatalogueId('')
      })
      .catch(() => {
        if (live) setCatalogues({ radars: EMPTY_LIST, sagw: EMPTY_LIST })
      })
    return () => { live = false }
  }, [canDeploy, deploySideId])

  useEffect(() => {
    if (!airDraft) {
      setAreaName('')
      setAreaType('NFZ')
      setLatitude('')
      setLongitude('')
      return
    }
    setLatitude(airDraft.latitude == null ? '' : String(airDraft.latitude))
    setLongitude(airDraft.longitude == null ? '' : String(airDraft.longitude))
  }, [airDraft])

  const airTool = drawingFor === 'air' && AIR_SHAPE_IDS.has(tool) ? tool : null
  const landTool = drawingFor === 'land' && LAND_SHAPE_IDS.has(tool) ? tool : null

  const addLand = () => {
    if (!landDraft || !landSideId || !landEchelonId) return
    const side = sides.find((row) => String(row.id) === String(landSideId))
    const echelon = echelonById(landEchelonId)
    addLandDeployment({
      id: `land-${Date.now().toString(36)}`,
      sideId: landSideId,
      sideName: side?.name || '',
      colour: side?.colour || '#2f6fed',
      echelonId: landEchelonId,
      echelonLabel: echelon?.label || '',
      shape: landDraft.shape,
      geometry: landDraft.geometry,
    })
    clearLandDraft()
    setLandEchelonId('')
    setTool('select')
  }

  const cancelLand = () => {
    clearLandDraft()
    setTool('select')
  }
  const pointerTool = POINTER_TOOLS.some((item) => item.id === tool) ? tool : null
  const measureTool = MEASURE_TOOLS.some((item) => item.id === tool) ? tool : null

  const addArea = () => {
    const name = String(areaName || '').trim()
    if (!airDraft || !sideId || !name) return
    const side = sides.find((row) => String(row.id) === String(sideId))
    setSaved((current) => [
      {
        id: `air-${Date.now().toString(36)}`,
        sideId,
        sideName: side?.name || '',
        areaName: name,
        areaType,
        latitude,
        longitude,
        shape: airDraft.shape,
      },
      ...current,
    ])
    clearAirDraft()
    setAreaName('')
    setTool('select')
  }

  const cancelDraft = () => {
    clearAirDraft()
  }

  const catalogueRows = deployKind === 'sagw' ? catalogues.sagw : catalogues.radars
  const chosen = catalogueRows.find((row) => String(row.id) === String(catalogueId))

  const placePreview = async () => {
    if (!deploySideId || !catalogueId || deployLat === '' || deployLon === '') {
      push('Side, catalogue, latitude, and longitude are required.', 'error')
      return
    }
    setDeployBusy(true)
    try {
      const preview = await previewDeployCoverage({
        kind: deployKind,
        sideId: Number(deploySideId),
        catalogueId,
        latitude: Number(deployLat),
        longitude: Number(deployLon),
        demLayerId: demLayerId ? Number(demLayerId) : null,
      })
      const side = sides.find((row) => String(row.id) === String(deploySideId))
      addPreview({
        id: `deploy-${Date.now().toString(36)}`,
        ...preview,
        sideName: side?.name || '',
      })
      push(preview.terrainNote || 'Coverage preview placed.', preview.mode === 'terrain' ? 'success' : 'info')
    } catch (error) {
      push(error?.message || 'Coverage could not be drawn.', 'error')
    } finally {
      setDeployBusy(false)
    }
  }

  return (
    <Stack spacing={0.75}>
      {measure ? (
        <Stack
          direction="row"
          spacing={0.75}
          sx={{
            alignItems: 'center',
            justifyContent: 'space-between',
            px: 1,
            py: 0.5,
            border: 1,
            borderColor: 'primary.main',
            borderRadius: 1,
            bgcolor: 'action.hover',
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: 700, minWidth: 0 }} noWrap>
            {measure}
          </Typography>
          <IconButton size="small" aria-label="Clear measurement" onClick={() => clearMeasureHold()}>
            <ClearIcon fontSize="small" />
          </IconButton>
        </Stack>
      ) : null}

      <Section title="Pointer" defaultOpen>
        <ToolGroup value={pointerTool} items={POINTER_TOOLS} onChange={setTool} />
      </Section>

      <Section title="Measure" defaultOpen={false}>
        <Stack spacing={0.75}>
          <ToolGroup value={measureTool} items={MEASURE_TOOLS} onChange={setTool} />
          <TextField
            size="small"
            type="number"
            label="Keep (sec)"
            value={measureDurationSec}
            onChange={(event) => setMeasureDurationSec(event.target.value)}
            slotProps={{ htmlInput: { min: 0, step: 1 } }}
            fullWidth
          />
        </Stack>
      </Section>

      <Section title="Air" defaultOpen={false}>
        <Stack spacing={0.75}>
          <ToolGroup value={airTool} items={AIR_SHAPES} onChange={setAirTool} />
          {!airDraft ? (
            <Typography variant="caption" color="text.secondary">
              Choose a shape, draw the area on the map, then fill the fields.
            </Typography>
          ) : (
            <Stack spacing={0.75} sx={{ pt: 0.25 }}>
              <Typography variant="caption" color="text.secondary">
                Area marked ({titleCase(airDraft.shape)}). Complete the fields.
              </Typography>
              <SearchSelect
                size="small"
                required
                label="Side"
                options={sides}
                value={sideId}
                onChange={setSideId}
                getOptionLabel={(side) => side.name}
                getOptionValue={(side) => String(side.id)}
                noOptionsText="No sides"
              />
              <TextField
                size="small"
                required
                label="Area Name"
                value={areaName}
                onChange={(event) => setAreaName(event.target.value)}
                fullWidth
              />
              <TextField
                select
                size="small"
                required
                label="Area Type"
                value={areaType}
                onChange={(event) => setAreaType(event.target.value)}
                fullWidth
              >
                {AREA_TYPES.map((row) => (
                  <MenuItem key={row.id} value={row.id}>{row.label}</MenuItem>
                ))}
              </TextField>
              <LocationFields
                latitude={latitude}
                longitude={longitude}
                onLatitude={setLatitude}
                onLongitude={setLongitude}
              />
              <Stack direction="row" spacing={0.75} sx={{ justifyContent: 'flex-end' }}>
                <Button size="small" onClick={cancelDraft} sx={{ textTransform: 'none' }}>
                  Cancel
                </Button>
                <Button
                  size="small"
                  variant="contained"
                  disabled={!sideId || !String(areaName || '').trim()}
                  onClick={addArea}
                  sx={{ textTransform: 'none' }}
                >
                  Add
                </Button>
              </Stack>
            </Stack>
          )}
          {saved.length ? (
            <Stack spacing={0.5}>
              {saved.map((row) => (
                <Stack
                  key={row.id}
                  direction="row"
                  spacing={0.5}
                  sx={{
                    alignItems: 'center',
                    px: 0.75,
                    py: 0.5,
                    border: 1,
                    borderColor: 'divider',
                    borderRadius: 1,
                  }}
                >
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="caption" noWrap sx={{ fontWeight: 700, display: 'block' }}>
                      {titleCase(row.areaName)} · {row.areaType}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" noWrap>
                      {titleCase(row.sideName)} · {titleCase(row.shape)}
                    </Typography>
                  </Box>
                  <Button
                    size="small"
                    onClick={() => setSaved((current) => current.filter((item) => item.id !== row.id))}
                    sx={{ textTransform: 'none', minWidth: 0 }}
                  >
                    Remove
                  </Button>
                </Stack>
              ))}
            </Stack>
          ) : null}
        </Stack>
      </Section>

      <Section title="Land" defaultOpen={false}>
        <Stack spacing={0.75}>
          <ToolGroup value={landTool} items={LAND_SHAPE_ITEMS} onChange={setLandTool} />
          {!landDraft ? (
            <Typography variant="caption" color="text.secondary">
              Choose a shape, draw it on the map, then choose the formation or unit and the side.
            </Typography>
          ) : (
            <Stack spacing={0.75} sx={{ pt: 0.25 }}>
              <Typography variant="caption" color="text.secondary">
                Shape drawn ({titleCase(landDraft.shape)}). Choose what is deployed here.
              </Typography>
              <TextField
                select
                size="small"
                required
                label="Formation / Unit"
                value={landEchelonId}
                onChange={(event) => setLandEchelonId(event.target.value)}
                fullWidth
              >
                {LAND_ECHELONS.map((row) => (
                  <MenuItem key={row.id} value={row.id}>
                    {row.label} · {row.sign}
                  </MenuItem>
                ))}
              </TextField>
              <SearchSelect
                size="small"
                required
                label="Side"
                options={sides}
                value={landSideId}
                onChange={setLandSideId}
                getOptionLabel={(side) => side.name}
                getOptionValue={(side) => String(side.id)}
                noOptionsText="No sides"
              />
              <Stack direction="row" spacing={0.75} sx={{ justifyContent: 'flex-end' }}>
                <Button size="small" onClick={cancelLand} sx={{ textTransform: 'none' }}>
                  Cancel
                </Button>
                <Button
                  size="small"
                  variant="contained"
                  disabled={!landSideId || !landEchelonId}
                  onClick={addLand}
                  sx={{ textTransform: 'none' }}
                >
                  Add
                </Button>
              </Stack>
            </Stack>
          )}
          {landDeployments.length ? (
            <Stack spacing={0.5}>
              {landDeployments.map((row) => (
                <Stack
                  key={row.id}
                  direction="row"
                  spacing={0.5}
                  sx={{
                    alignItems: 'center',
                    px: 0.75,
                    py: 0.5,
                    border: 1,
                    borderColor: 'divider',
                    borderRadius: 1,
                  }}
                >
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="caption" noWrap sx={{ fontWeight: 700, display: 'block' }}>
                      {row.echelonLabel} · {echelonById(row.echelonId)?.sign}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" noWrap>
                      {titleCase(row.sideName)} · {titleCase(row.shape)}
                    </Typography>
                  </Box>
                  <Button
                    size="small"
                    onClick={() => removeLandDeployment(row.id)}
                    sx={{ textTransform: 'none', minWidth: 0 }}
                  >
                    Remove
                  </Button>
                </Stack>
              ))}
            </Stack>
          ) : null}
        </Stack>
      </Section>

      {canDeploy ? (
        <Section title="Deploy" defaultOpen={false}>
          <Stack spacing={0.75}>
            <ToggleButtonGroup
              exclusive
              size="small"
              value={deployKind}
              onChange={(_, next) => {
                if (!next) return
                setDeployKind(next)
                setCatalogueId('')
              }}
              sx={TOOL_GROUP_SX}
            >
              {DEPLOY_KINDS.map((item) => (
                <ToggleButton key={item.id} value={item.id} aria-label={item.label}>
                  {item.label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
            <SearchSelect
              size="small"
              required
              label="Side"
              options={sides}
              value={deploySideId}
              onChange={setDeploySideId}
              getOptionLabel={(side) => side.name}
              getOptionValue={(side) => String(side.id)}
              disabled={!admin}
              noOptionsText="No sides"
            />
            <SearchSelect
              size="small"
              required
              label={deployKind === 'sagw' ? 'SAGW' : 'Radar'}
              options={catalogueRows}
              value={catalogueId}
              onChange={setCatalogueId}
              getOptionLabel={(row) => row.name}
              getOptionValue={(row) => String(row.id)}
              noOptionsText="No catalogue rows"
            />
            <TextField
              size="small"
              label="Antenna Height (M)"
              value={chosen?.antennaHeightM == null ? '' : String(chosen.antennaHeightM)}
              slotProps={{ input: { readOnly: true } }}
              fullWidth
            />
            <SearchSelect
              size="small"
              label="DEM Layer"
              clearLabel="None"
              options={demLayers}
              value={demLayerId}
              onChange={setDemLayerId}
              getOptionLabel={(layer) => layer.label || layer.code}
              getOptionValue={(layer) => String(layer.id)}
              noOptionsText="No verified DEM layers"
            />
            <LocationFields
              latitude={deployLat}
              longitude={deployLon}
              onLatitude={setDeployLat}
              onLongitude={setDeployLon}
            />
            <Button
              size="small"
              variant="contained"
              disabled={deployBusy}
              onClick={placePreview}
              sx={{ textTransform: 'none', alignSelf: 'flex-end' }}
            >
              Preview
            </Button>
            {previewSites.length ? (
              <Stack spacing={0.5}>
                {previewSites.map((row) => (
                  <Stack
                    key={row.id}
                    direction="row"
                    spacing={0.5}
                    sx={{
                      alignItems: 'center',
                      px: 0.75,
                      py: 0.5,
                      border: 1,
                      borderColor: 'divider',
                      borderRadius: 1,
                    }}
                  >
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="caption" noWrap sx={{ fontWeight: 700, display: 'block' }}>
                        {titleCase(row.name)} · {row.kind === 'sagw' ? 'SAGW' : 'Radar'}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap>
                        {titleCase(row.sideName)} · {row.mode === 'terrain' ? 'Terrain' : 'Circle'}
                      </Typography>
                    </Box>
                    <Button
                      size="small"
                      onClick={() => removePreview(row.id)}
                      sx={{ textTransform: 'none', minWidth: 0 }}
                    >
                      Remove
                    </Button>
                  </Stack>
                ))}
              </Stack>
            ) : null}
          </Stack>
        </Section>
      ) : null}
    </Stack>
  )
}
