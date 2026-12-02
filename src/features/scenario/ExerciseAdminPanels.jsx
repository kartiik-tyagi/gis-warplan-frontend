import { useCallback, useEffect, useState } from 'react'
import {
  Alert,
  Chip,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  TextField,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import { ApiError } from '../../shared/api/errors'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { del, get, post, put } from '../../shared/api/http'
import { loadMoonPhases } from '../../shared/api/moonPhases'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { formatDateTime } from '../../shared/lib/formatDateTime'
import { logger } from '../../shared/lib/logger'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { IconAction } from '../../shared/ui/IconAction'
import { LoadingState } from '../../shared/ui/LoadingState'
import { useToastStore } from '../feedback/useToastStore'
import { useSessionStore } from '../session/useSessionStore'

const EMPTY_SCENARIO = {
  name: '',
  dateTime: '',
  generalIdea: '',
  openingNarrative: '',
  specialIdea: '',
}

const EMPTY_GAME = {
  name: '',
  dateTime: '',
  sunrise: '',
  sunset: '',
  moonphases: '',
  description: '',
}

function clip(text, length = 80) {
  if (!text) return ''
  const value = String(text)
  return value.length > length ? `${value.slice(0, length - 1)}…` : value
}

function toLocalInput(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 16)
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function fromLocalInput(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 19)
}

function toTimeInput(value) {
  if (!value) return ''
  return String(value).slice(0, 5)
}

function fromTimeInput(value) {
  if (!value) return null
  return value.length === 5 ? `${value}:00` : value
}

/**
 * List + form + activate/delete shared by scenarios and games.
 * `listPath` is null until a parent (scenario) is chosen; `itemPath(id)` addresses a single record.
 */
function ExerciseCrud({ noun, listPath, itemPath, deactivatePath, empty, toBody, primary, secondary, extraFields, details, disabledNote }) {
  const push = useToastStore((state) => state.push)
  const refreshSession = useSessionStore((state) => state.refresh)
  const [items, setItems] = useState(null)
  const [selectedId, setSelectedId] = useState('new')
  const [form, setForm] = useState(empty)
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const fail = useCallback((error, fallback) => {
    const text = error?.message || fallback
    setErrors(error?.fieldErrors || {})
    setMessage(text)
    push(text, 'error')
    logger.warn(`${noun}.admin.failed`, { code: error?.code, message: text })
  }, [noun, push])

  const reset = useCallback((record) => {
    setSelectedId(record ? record.id : 'new')
    setForm(record ? Object.fromEntries(Object.keys(empty).map((key) => [key, record[key] ?? ''])) : empty)
    setErrors({})
    setMessage('')
  }, [empty])

  const load = useCallback(async () => {
    if (!listPath) {
      setItems(EMPTY_LIST)
      return
    }
    try {
      setItems((await get(listPath)) || EMPTY_LIST)
    } catch (error) {
      setItems(EMPTY_LIST)
      fail(error, `The ${noun}s could not be loaded.`)
    }
  }, [listPath, noun, fail])

  useEffect(() => {
    setItems(null)
    reset(null)
    load()
  }, [load, reset])

  const selected = items?.find((item) => item.id === selectedId) || null
  const change = (name, value) => setForm((current) => ({ ...current, [name]: value }))

  const run = async (action, fallback) => {
    setBusy(true)
    setErrors({})
    setMessage('')
    try {
      return await action()
    } catch (error) {
      fail(error, fallback)
      return undefined
    } finally {
      setBusy(false)
    }
  }

  const syncShell = async () => {
    try {
      await refreshSession()
    } catch (error) {
      logger.warn(`${noun}.admin.session_refresh_failed`, { message: error?.message })
    }
  }

  const save = () =>
    run(async () => {
      const isNew = selectedId === 'new'
      const body = toBody(form)
      if (!body.name) {
        throw new ApiError(`Enter a ${noun} name.`, 'VALIDATION', { fieldErrors: { name: 'Required' } })
      }
      const saved = isNew ? await post(listPath, body) : await put(itemPath(selectedId), body)
      logger.info(`${noun}.admin.${isNew ? 'created' : 'updated'}`, { id: saved?.id ?? selectedId })
      push(`${noun[0].toUpperCase()}${noun.slice(1)} saved.`, 'success')
      await load()
      await syncShell()
      if (saved) reset(saved)
    }, `The ${noun} could not be saved.`)

  const activate = () =>
    run(async () => {
      await post(`${itemPath(selectedId)}/activate`)
      logger.info(`${noun}.admin.activated`, { id: selectedId })
      push(`${noun[0].toUpperCase()}${noun.slice(1)} activated.`, 'success')
      await load()
      await syncShell()
    }, `The ${noun} could not be activated.`)

  const deactivate = () =>
    run(async () => {
      await post(deactivatePath)
      logger.info(`${noun}.admin.deactivated`, { id: selectedId })
      push(`${noun[0].toUpperCase()}${noun.slice(1)} deactivated.`, 'success')
      await load()
      await syncShell()
    }, `The ${noun} could not be deactivated.`)

  const remove = () =>
    run(async () => {
      await del(itemPath(selectedId))
      logger.info(`${noun}.admin.deleted`, { id: selectedId })
      push(`${noun[0].toUpperCase()}${noun.slice(1)} deleted.`, 'success')
      setConfirmDelete(false)
      await load()
      await syncShell()
      reset(null)
    }, `The ${noun} could not be deleted.`)

  if (!listPath) {
    return <Alert severity="info">{disabledNote || `Choose a parent to manage ${noun}s.`}</Alert>
  }
  if (!items) return <LoadingState label={`Loading ${noun}s`} />

  return (
    <Stack spacing={1.5} direction={{ xs: 'column', md: 'row' }} useFlexGap sx={{ alignItems: 'stretch' }}>
      <Stack spacing={1} sx={{ width: { md: 280 }, flexShrink: 0 }}>
        <IconAction
          label={`New ${noun}`}
          icon={<AddIcon fontSize="small" />}
          onClick={() => reset(null)}
          disabled={busy}
          variant={selectedId === 'new' ? 'contained' : 'icon'}
        />
        <List dense disablePadding sx={{ border: 1, borderColor: 'divider', borderRadius: 1, maxHeight: 360, overflow: 'auto' }}>
          {items.map((item) => (
            <ListItemButton key={item.id} selected={item.id === selectedId} onClick={() => reset(item)} disabled={busy}>
              <ListItemText
                primary={primary(item)}
                secondary={secondary?.(item)}
                primaryTypographyProps={{ noWrap: true }}
                secondaryTypographyProps={{ noWrap: true }}
              />
              {item.active ? <Chip size="small" color="success" label="Active" sx={{ ml: 1 }} /> : null}
            </ListItemButton>
          ))}
          {!items.length ? (
            <ListItemText sx={{ px: 2, py: 1.5 }} secondary={`No ${noun}s yet.`} />
          ) : null}
        </List>
      </Stack>

      <Stack spacing={1.5} sx={{ flex: 1, minWidth: 0 }}>
        {message ? <Alert severity="error">{message}</Alert> : null}
        <TextField
          size="small"
          label="Name"
          required
          value={form.name}
          onChange={(event) => change('name', event.target.value)}
          error={Boolean(errors.name)}
          helperText={errors.name || undefined}
        />
        {extraFields?.({ form, errors, change, selected })}
        {selected && details ? details(selected) : null}
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          <IconAction label="Save" icon={<SaveOutlinedIcon fontSize="small" />} onClick={save} disabled={busy} variant="contained" />
          {selectedId !== 'new' && selected?.active && deactivatePath ? (
            <IconAction label="Deactivate" icon={<BlockOutlinedIcon fontSize="small" />} onClick={deactivate} disabled={busy} />
          ) : null}
          {selectedId !== 'new' && !selected?.active ? (
            <IconAction label="Activate" icon={<PlayArrowIcon fontSize="small" />} onClick={activate} disabled={busy} variant="contained" />
          ) : null}
          {selectedId !== 'new' ? (
            <IconAction
              label="Delete"
              icon={<DeleteOutlinedIcon fontSize="small" />}
              color="error"
              onClick={() => setConfirmDelete(true)}
              disabled={busy || selected?.active}
            />
          ) : null}
        </Stack>
      </Stack>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${noun}?`}
        body={`Delete “${selected?.name || noun}”? This cannot be undone.`}
        confirmLabel="Delete"
        busy={busy}
        onClose={() => setConfirmDelete(false)}
        onConfirm={remove}
      />
    </Stack>
  )
}

/** Scenarios: plot fields + activate (needs MANAGE_SCENARIO). */
export function ScenarioAdminPanel() {
  return (
    <ExerciseCrud
      noun="scenario"
      listPath="/scenarios"
      itemPath={(id) => `/scenarios/${id}`}
      deactivatePath="/scenarios/deactivate"
      empty={EMPTY_SCENARIO}
      toBody={(form) => ({
        name: form.name.trim(),
        dateTime: fromLocalInput(form.dateTime),
        generalIdea: form.generalIdea || null,
        openingNarrative: form.openingNarrative || null,
        specialIdea: form.specialIdea || null,
      })}
      primary={(item) => item.name}
      secondary={(item) => item.dateTime ? formatDateTime(item.dateTime) : clip(item.generalIdea)}
      extraFields={({ form, errors, change }) => (
        <>
          <TextField
            size="small"
            type="datetime-local"
            label="Scenario Date and Time"
            value={form.dateTime ? toLocalInput(form.dateTime) : ''}
            onChange={(event) => change('dateTime', event.target.value)}
            error={Boolean(errors.dateTime)}
            helperText={errors.dateTime || undefined}
            slotProps={{
              inputLabel: { shrink: true },
              htmlInput: { placeholder: '' },
            }}
          />
          <TextField
            size="small"
            label="General Idea"
            multiline
            minRows={2}
            value={form.generalIdea}
            onChange={(event) => change('generalIdea', event.target.value)}
            error={Boolean(errors.generalIdea)}
            helperText={errors.generalIdea || undefined}
          />
          <TextField
            size="small"
            label="Opening Narrative"
            multiline
            minRows={3}
            value={form.openingNarrative}
            onChange={(event) => change('openingNarrative', event.target.value)}
            error={Boolean(errors.openingNarrative)}
            helperText={errors.openingNarrative || undefined}
          />
          <TextField
            size="small"
            label="Special Idea"
            multiline
            minRows={2}
            value={form.specialIdea}
            onChange={(event) => change('specialIdea', event.target.value)}
            error={Boolean(errors.specialIdea)}
            helperText={errors.specialIdea || undefined}
          />
        </>
      )}
    />
  )
}

/** Games of one scenario: CRUD plus activation (needs MANAGE_GAME). */
export function GameAdminPanel() {
  const push = useToastStore((state) => state.push)
  const [scenarios, setScenarios] = useState(null)
  const [scenarioId, setScenarioId] = useState('')
  const [phases, setPhases] = useState(EMPTY_LIST)

  useEffect(() => {
    let live = true
    loadMoonPhases()
      .then((rows) => {
        if (live) setPhases(rows)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    let live = true
    get('/scenarios')
      .then((rows) => {
        if (!live) return
        const list = rows || EMPTY_LIST
        setScenarios(list)
        setScenarioId((current) => current || (list.find((row) => row.active) || list[0])?.id || '')
      })
      .catch((error) => {
        if (!live) return
        setScenarios(EMPTY_LIST)
        push(error?.message || 'The scenarios could not be loaded.', 'error')
        logger.warn('game.admin.scenarios.failed', { message: error?.message })
      })
    return () => {
      live = false
    }
  }, [push])

  if (!scenarios) return <LoadingState label="Loading scenarios" />

  return (
    <Stack spacing={1.5}>
      <SearchSelect
        size="small"
        label="Scenario"
        options={scenarios}
        value={scenarioId}
        onChange={setScenarioId}
        disabled={!scenarios.length}
        getOptionLabel={(item) => `${item.name}${item.active ? ' · active' : ''}`}
        getOptionValue={(item) => item.id}
        fullWidth={false}
        sx={{ flex: { xs: '1 1 100%', sm: '1 1 14rem' }, minWidth: { xs: '100%', sm: '14rem' }, maxWidth: '100%', width: 'auto' }}
      />
      <ExerciseCrud
        key={scenarioId}
        noun="game"
        listPath={scenarioId ? `/scenarios/${scenarioId}/games` : null}
        itemPath={(id) => `/games/${id}`}
        deactivatePath="/games/deactivate"
        empty={EMPTY_GAME}
        toBody={(form) => ({
          name: form.name.trim(),
          dateTime: fromLocalInput(form.dateTime),
          sunrise: fromTimeInput(form.sunrise),
          sunset: fromTimeInput(form.sunset),
          moonphases: form.moonphases || null,
          description: form.description || null,
          metadata: null,
        })}
        primary={(item) => item.name}
        secondary={(item) => item.dateTime ? formatDateTime(item.dateTime) : clip(item.description)}
        disabledNote="Choose a scenario to manage its games."
        extraFields={({ form, errors, change, selected }) => (
          <>
            <TextField
              size="small"
              type="datetime-local"
              label="Date and Time"
              InputLabelProps={{ shrink: true }}
              value={form.dateTime ? toLocalInput(form.dateTime) : form.dateTime}
              onChange={(event) => change('dateTime', event.target.value)}
              error={Boolean(errors.dateTime)}
              helperText={errors.dateTime || undefined}
            />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <TextField
                size="small"
                type="time"
                label="Sunrise"
                InputLabelProps={{ shrink: true }}
                value={toTimeInput(form.sunrise)}
                onChange={(event) => change('sunrise', event.target.value)}
                error={Boolean(errors.sunrise)}
                helperText={errors.sunrise || undefined}
                fullWidth
              />
              <TextField
                size="small"
                type="time"
                label="Sunset"
                InputLabelProps={{ shrink: true }}
                value={toTimeInput(form.sunset)}
                onChange={(event) => change('sunset', event.target.value)}
                error={Boolean(errors.sunset)}
                helperText={errors.sunset || undefined}
                fullWidth
              />
            </Stack>
            <SearchSelect
              size="small"
              label="Moon Phase"
              clearLabel="None"
              options={phases}
              value={form.moonphases}
              onChange={(id) => change('moonphases', id)}
              error={Boolean(errors.moonphases)}
              helperText={errors.moonphases || undefined}
              getOptionLabel={(phase) => phase.label}
              getOptionValue={(phase) => phase.code}
            />
            <TextField
              size="small"
              label="Description"
              multiline
              minRows={2}
              value={form.description}
              onChange={(event) => change('description', event.target.value)}
              error={Boolean(errors.description)}
              helperText={errors.description || undefined}
            />
            {selected ? (
              <Chip size="small" color={selected.active ? 'success' : 'default'} label={selected.active ? 'Active' : 'Inactive'} sx={{ alignSelf: 'flex-start' }} />
            ) : null}
          </>
        )}
      />
    </Stack>
  )
}
