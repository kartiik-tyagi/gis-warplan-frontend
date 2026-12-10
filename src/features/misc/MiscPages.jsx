import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Checkbox,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { CreateAction } from '../../shared/ui/CreateAction'
import { EntityCard } from '../../shared/ui/EntityCard'
import { EnumChoiceField } from '../../shared/ui/EnumChoiceField'
import { EditorColumn, FormGrid } from '../../shared/ui/FormGrid'
import { IconAction } from '../../shared/ui/IconAction'
import { StandardDataHub } from '../../shared/ui/StandardDataHub'
import { StickyBack } from '../../shared/ui/StickyBack'
import { numOrEmpty, parseNum } from '../../shared/ui/stdForm'
import { LocationFields } from '../../shared/map/LocationFields'
import { get } from '../../shared/api/http'
import { listEnumChoices } from '../../shared/api/enumChoices'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { LoadingState } from '../../shared/ui/LoadingState'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { useToastStore } from '../feedback/useToastStore'
import { FunctionalityCodes, hasFunctionality } from '../../shared/auth/functionalityCodes'
import { useSessionStore } from '../session/useSessionStore'
import { loadMiscBook, saveMiscBook } from './miscApi'
import { emptyMiscBook, removeById, uid, upsertById } from './miscModel'

const TABS = [
  { id: 'lrv', label: 'LRV' },
  { id: 'bases', label: 'Bases' },
  { id: 'radars', label: 'Radar' },
  { id: 'sagw', label: 'SAGW' },
  { id: 'uav', label: 'UAV' },
  { id: 'ucav', label: 'UCAV' },
]

const CATALOGUE = {
  lrv: {
    key: 'lrv',
    route: 'lrv',
    prefix: 'lrv',
    enums: [
      { field: 'typeCode', listKey: 'lrv-type', label: 'Type' },
      { field: 'explosiveTypeCode', listKey: 'lrv-explosive-type', label: 'Explosive type' },
    ],
    numbers: [
      { field: 'rangeM', label: 'Range (m)', min: 0 },
      { field: 'payload', label: 'Payload' },
      { field: 'cepM', label: 'CEP (m)', min: 0 },
      { field: 'speedMps', label: 'Speed (m/s)', min: 0 },
      { field: 'sskp', label: 'SSKP (0–1)', min: 0, max: 1 },
    ],
  },
  bases: {
    key: 'bases',
    route: 'bases',
    prefix: 'base',
    location: true,
  },
  radars: {
    key: 'radars',
    route: 'radars',
    prefix: 'radar',
    enums: [
      { field: 'radarTypeCode', listKey: 'radar-type', label: 'Radar type' },
      { field: 'frequencyBandCode', listKey: 'radar-frequency-band', label: 'Frequency band' },
    ],
    numbers: [
      { field: 'elevationCoverageDeg', label: 'Elevation coverage (degrees)' },
      { field: 'maxHeightM', label: 'Max height (m)', min: 0 },
      { field: 'maxRangeM', label: 'Max range (m)', min: 0 },
    ],
    flags: [
      { field: 'recuperable', label: 'Recuperable' },
      { field: 'mobile', label: 'Mobile' },
    ],
  },
  sagw: {
    key: 'sagw',
    route: 'sagw',
    prefix: 'sagw',
    numbers: [
      { field: 'detectionRangeM', label: 'Detection range (m)', min: 0 },
      { field: 'engageRangeM', label: 'Engage range (m)', min: 0 },
      { field: 'killRangeM', label: 'Kill range (m)', min: 0 },
      { field: 'pkAbove3000', label: 'Kill probability above 3000 m', min: 0, max: 1 },
      { field: 'pk1000To3000', label: 'Kill probability 1000–3000 m', min: 0, max: 1 },
      { field: 'pk300To1000', label: 'Kill probability 300–1000 m', min: 0, max: 1 },
      { field: 'pkBelow300', label: 'Kill probability below 300 m', min: 0, max: 1 },
    ],
  },
  uav: {
    key: 'uav',
    route: 'uav',
    prefix: 'uav',
    enums: [
      { field: 'typeCode', listKey: 'uav-type', label: 'Type' },
    ],
    numbers: [
      { field: 'maxSpeedMps', label: 'Max speed (m/s)', min: 0 },
      { field: 'rangeM', label: 'Range (m)', min: 0 },
      { field: 'enduranceHours', label: 'Endurance (hours)', min: 0 },
      { field: 'minAltitudeM', label: 'Min altitude (m)', min: 0 },
      { field: 'maxAltitudeM', label: 'Max altitude (m)', min: 0 },
      { field: 'sensorRangeM', label: 'Sensor range (m)', min: 0 },
    ],
  },
  ucav: {
    key: 'ucav',
    route: 'ucav',
    prefix: 'ucav',
    enums: [
      { field: 'typeCode', listKey: 'ucav-type', label: 'Type' },
    ],
    numbers: [
      { field: 'maxSpeedMps', label: 'Max speed (m/s)', min: 0 },
      { field: 'combatRangeM', label: 'Combat range (m)', min: 0 },
      { field: 'enduranceHours', label: 'Endurance (hours)', min: 0 },
      { field: 'minAltitudeM', label: 'Min altitude (m)', min: 0 },
      { field: 'maxAltitudeM', label: 'Max altitude (m)', min: 0 },
      { field: 'payload', label: 'Payload' },
      { field: 'sensorRangeM', label: 'Sensor range (m)', min: 0 },
    ],
  },
}

function blankRow(def) {
  const row = { id: uid(def.prefix), name: '' }
  ;(def.enums || []).forEach((field) => { row[field.field] = '' })
  ;(def.numbers || []).forEach((field) => { row[field.field] = null })
  ;(def.flags || []).forEach((field) => { row[field.field] = false })
  if (def.location) {
    row.latitude = null
    row.longitude = null
  }
  return row
}

function cardMeta(row, def) {
  if (def.key === 'bases') return ''
  const type = row.typeCode || row.radarTypeCode || row.frequencyBandCode
  return type || ''
}

function MiscHub() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canEdit = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_STANDARD_ORBAT)
  const [sides, setSides] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('tab') || 'lrv'
  const sideId = searchParams.get('sideId') || ''

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const rows = ((await get('/sides')) || EMPTY_LIST).filter((side) => side.kind === 'country')
        if (!live) return
        setSides(rows)
        if (!sideId && rows[0]) {
          setSearchParams({ tab, sideId: String(rows[0].id) }, { replace: true })
        }
      } catch (error) {
        if (!live) return
        setSides(EMPTY_LIST)
        push(error?.message || 'Sides could not be loaded.', 'error')
      }
    })()
    return () => { live = false }
  }, [push, setSearchParams, sideId, tab])

  if (!sides) return <LoadingState label="Loading sides" />

  const catalogue = CATALOGUE[tab]
  const createAction = catalogue ? (
    <CreateAction
      label={TABS.find((item) => item.id === tab)?.label || 'Add'}
      onClick={() => navigate(`/standard/misc/${catalogue.route}/new?sideId=${sideId}`)}
    />
  ) : null

  return (
    <StandardDataHub
      sides={sides}
      sideId={sideId}
      onSideChange={(id) => setSearchParams({ tab, sideId: id })}
      tabs={TABS}
      tab={tab}
      onTabChange={(next) => setSearchParams({ tab: next, sideId })}
      canEdit={canEdit}
      viewOnlyMessage="You can view Miscellaneous Standard Data. Saving needs Manage Standard ORBAT."
      createAction={createAction}
    >
      <MiscSideBook
        sideId={sideId}
        tab={tab}
        canEdit={canEdit}
        onOpen={(kind, id) => navigate(`/standard/misc/${kind}/${id}?sideId=${sideId}`)}
      />
    </StandardDataHub>
  )
}

function MiscSideBook({ sideId, tab, canEdit, onOpen }) {
  const push = useToastStore((state) => state.push)
  const [orbat, setOrbat] = useState(undefined)
  const [misc, setMisc] = useState(emptyMiscBook())
  const [pendingDelete, setPendingDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const reload = useCallback(async () => {
    try {
      const loaded = await loadMiscBook(sideId)
      setOrbat(loaded.orbat)
      setMisc(loaded.misc)
    } catch (error) {
      setOrbat(null)
      setMisc(emptyMiscBook())
      push(error?.message || 'Miscellaneous data could not be loaded.', 'error')
    }
  }, [push, sideId])

  useEffect(() => { reload() }, [reload])

  if (orbat === undefined) return <LoadingState label="Loading miscellaneous data" />
  if (!orbat) {
    return <Alert severity="warning">This side has no standard ORBAT yet. Open ORBAT and create the side root first.</Alert>
  }

  const def = CATALOGUE[tab]
  if (!def) return null
  const rows = misc[def.key] || []
  const bases = def.key === 'bases'

  const removeBase = async () => {
    if (!pendingDelete) return
    setDeleting(true)
    try {
      const next = { ...misc, bases: removeById(misc.bases, pendingDelete.id) }
      const saved = await saveMiscBook(sideId, next, orbat)
      setOrbat(saved.orbat)
      setMisc(saved.misc)
      setPendingDelete(null)
      push('Base removed.', 'success')
    } catch (error) {
      push(error?.message || 'The base could not be removed.', 'error')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Stack spacing={0.75}>
      {!rows.length ? <Typography variant="body2" color="text.secondary">No entries yet.</Typography> : null}
      {rows.map((row) => (
        <EntityCard
          key={row.id}
          title={row.name}
          meta={cardMeta(row, def)}
          onClick={() => onOpen(def.route, row.id)}
          actions={canEdit ? (
            <>
              <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => onOpen(def.route, row.id)} />
              {bases ? (
                <IconAction label="Delete" color="error" icon={<DeleteOutlinedIcon fontSize="small" />} onClick={() => setPendingDelete(row)} />
              ) : null}
            </>
          ) : null}
        />
      ))}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Remove base"
        message={pendingDelete ? `Remove ${pendingDelete.name}?` : ''}
        confirmLabel="Remove"
        busy={deleting}
        onClose={() => { if (!deleting) setPendingDelete(null) }}
        onConfirm={removeBase}
      />
    </Stack>
  )
}

function MiscEditor({ kind }) {
  const def = CATALOGUE[kind]
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const sideId = searchParams.get('sideId') || ''
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canAddEnum = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_ENUMS)
  const creating = id === 'new'
  const [orbat, setOrbat] = useState(null)
  const [misc, setMisc] = useState(emptyMiscBook())
  const [choices, setChoices] = useState({})
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const enumFields = def.enums || []
        const [loaded, ...lists] = await Promise.all([
          loadMiscBook(sideId),
          ...enumFields.map((field) => listEnumChoices(field.listKey, sideId)),
        ])
        if (!live) return
        setOrbat(loaded.orbat)
        setMisc(loaded.misc)
        const nextChoices = {}
        enumFields.forEach((field, index) => {
          nextChoices[field.listKey] = lists[index] || EMPTY_LIST
        })
        setChoices(nextChoices)
        const existing = (loaded.misc[def.key] || []).find((row) => String(row.id) === String(id))
        setDraft(existing ? { ...blankRow(def), ...existing } : blankRow(def))
      } catch (error) {
        push(error?.message || 'Entry could not be loaded.', 'error')
        navigate(`/standard/misc?tab=${def.route}&sideId=${sideId}`)
      }
    })()
    return () => { live = false }
  }, [def, id, navigate, push, sideId])

  if (!draft) return <LoadingState label="Loading" />

  const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }))

  const save = async () => {
    if (!draft.name.trim()) {
      push('Name is required.', 'warning')
      return
    }
    const missingEnum = (def.enums || []).find((field) => !String(draft[field.field] || '').trim())
    if (missingEnum) {
      push(`${missingEnum.label} is required.`, 'warning')
      return
    }
    if (def.location && (parseNum(draft.latitude) == null || parseNum(draft.longitude) == null)) {
      push('Latitude and longitude are required.', 'warning')
      return
    }
    const missingNumber = (def.numbers || []).find((field) => field.required && parseNum(draft[field.field]) == null)
    if (missingNumber) {
      push(`${missingNumber.label} is required.`, 'warning')
      return
    }
    setBusy(true)
    try {
      const row = {
        ...draft,
        name: draft.name.trim(),
      }
      ;(def.numbers || []).forEach((field) => {
        row[field.field] = parseNum(draft[field.field])
      })
      ;(def.flags || []).forEach((field) => {
        row[field.field] = Boolean(draft[field.field])
      })
      const next = {
        ...misc,
        [def.key]: upsertById(misc[def.key], row),
      }
      await saveMiscBook(sideId, next, orbat)
      push(creating ? 'Created.' : 'Saved.', 'success')
      navigate(`/standard/misc?tab=${def.route}&sideId=${sideId}`)
    } catch (error) {
      push(error?.message || 'Could not save.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const next = {
        ...misc,
        [def.key]: removeById(misc[def.key], draft.id),
      }
      await saveMiscBook(sideId, next, orbat)
      push('Removed.', 'success')
      navigate(`/standard/misc?tab=${def.route}&sideId=${sideId}`)
    } catch (error) {
      push(error?.message || 'Could not remove.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ExerciseLayout>
      <EditorColumn>
        <StickyBack onClick={() => navigate(`/standard/misc?tab=${def.route}&sideId=${sideId}`)} disabled={busy} />
        <TextField size="small" required label="Name" value={draft.name} onChange={(e) => set('name', e.target.value)} />
        {def.location ? (
          <LocationFields
            required
            disabled={busy}
            latitude={draft.latitude ?? ''}
            longitude={draft.longitude ?? ''}
            onLatitude={(value) => set('latitude', value)}
            onLongitude={(value) => set('longitude', value)}
          />
        ) : null}
        {(def.enums || []).map((field) => (
          <EnumChoiceField
            key={field.field}
            listKey={field.listKey}
            label={field.label}
            required
            options={choices[field.listKey] || EMPTY_LIST}
            value={draft[field.field] || ''}
            onChange={(code) => set(field.field, code)}
            canAdd={canAddEnum}
            sideId={sideId}
            disabled={busy}
            onAdded={(created) => {
              setChoices((current) => {
                const list = current[field.listKey] || []
                if (list.some((row) => row.code === created.code)) return current
                return { ...current, [field.listKey]: [...list, created] }
              })
            }}
          />
        ))}
        <FormGrid>
          {(def.numbers || []).map((field) => (
            <TextField
              key={field.field}
              size="small"
              type="number"
              required={Boolean(field.required)}
              label={field.label}
              value={numOrEmpty(draft[field.field])}
              onChange={(e) => set(field.field, e.target.value)}
              inputProps={{
                ...(field.min != null ? { min: field.min } : {}),
                ...(field.max != null ? { max: field.max } : {}),
                step: 'any',
              }}
            />
          ))}
        </FormGrid>
        {(def.flags || []).map((field) => (
          <FormControlLabel
            key={field.field}
            control={(
              <Checkbox
                checked={Boolean(draft[field.field])}
                onChange={(event) => set(field.field, event.target.checked)}
              />
            )}
            label={field.label}
          />
        ))}
        <Stack direction="row" spacing={1}>
          <IconAction label={busy ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy} onClick={save} />
          {!creating ? <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} disabled={busy} onClick={remove} /> : null}
        </Stack>
      </EditorColumn>
    </ExerciseLayout>
  )
}

export function MiscHubPage() {
  return <MiscHub />
}

export function MiscLrvEditorPage() {
  return <MiscEditor kind="lrv" />
}

export function MiscBaseEditorPage() {
  return <MiscEditor kind="bases" />
}

export function MiscRadarEditorPage() {
  return <MiscEditor kind="radars" />
}

export function MiscSagwEditorPage() {
  return <MiscEditor kind="sagw" />
}

export function MiscUavEditorPage() {
  return <MiscEditor kind="uav" />
}

export function MiscUcavEditorPage() {
  return <MiscEditor kind="ucav" />
}
