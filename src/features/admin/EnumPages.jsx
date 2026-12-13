import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Box,
  Checkbox,
  Chip,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import { CreateAction } from '../../shared/ui/CreateAction'
import { EntityCard } from '../../shared/ui/EntityCard'
import { IconAction } from '../../shared/ui/IconAction'
import { get, post, put } from '../../shared/api/http'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { logger } from '../../shared/lib/logger'
import { LoadingState } from '../../shared/ui/LoadingState'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { useToastStore } from '../feedback/useToastStore'

function matches(value, query) {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return String(value || '').toLowerCase().includes(needle)
}

function stickyBack(onClick, disabled) {
  return (
    <Box sx={{ position: 'sticky', top: 0, zIndex: 2, py: 0.5, bgcolor: 'background.paper' }}>
      <IconAction label="Back" icon={<ArrowBackIcon fontSize="small" />} onClick={onClick} disabled={disabled} />
    </Box>
  )
}

export function EnumListsPage() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const [rows, setRows] = useState(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const listed = (await get('/enums')) || EMPTY_LIST
        if (live) setRows(listed)
      } catch (error) {
        if (!live) return
        setRows(EMPTY_LIST)
        push(error?.message || 'The lists could not be loaded.', 'error')
      }
    })()
    return () => {
      live = false
    }
  }, [push])

  const visible = useMemo(() => (rows || EMPTY_LIST).filter((row) => matches(row.label, query)), [rows, query])

  if (!rows) return <LoadingState label="Loading lists" />

  return (
    <ExerciseLayout>
      <Stack spacing={1.25}>
        <TextField label="Find a list" value={query} onChange={(event) => setQuery(event.target.value)} fullWidth size="small" />
        {!visible.length ? (
          <Typography variant="body2" color="text.secondary">
            No lists match.
          </Typography>
        ) : (
          visible.map((row) => (
            <EntityCard
              key={row.key}
              title={row.label}
              actions={
                <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => navigate(`/standard/enums/${row.key}`)} />
              }
            />
          ))
        )}
      </Stack>
    </ExerciseLayout>
  )
}

export function EnumValuesPage() {
  const { list } = useParams()
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const [meta, setMeta] = useState(null)
  const [rows, setRows] = useState(null)
  const [sides, setSides] = useState(EMPTY_LIST)
  const [query, setQuery] = useState('')
  const [sideFilter, setSideFilter] = useState('')

  const load = useCallback(async () => {
    const lists = (await get('/enums')) || EMPTY_LIST
    const found = lists.find((item) => item.key === list)
    if (!found) {
      push('The list was not found.', 'error')
      navigate('/standard/enums', { replace: true })
      return
    }
    setMeta(found)
    const values = (await get(`/enums/${list}`)) || EMPTY_LIST
    setRows(values)
    if (found.sideSpecific) {
      const allSides = (await get('/sides')) || EMPTY_LIST
      setSides(allSides.filter((side) => side.kind === 'country'))
    }
  }, [list, navigate, push])

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        await load()
      } catch (error) {
        if (!live) return
        push(error?.message || 'The choices could not be loaded.', 'error')
        navigate('/standard/enums', { replace: true })
      }
    })()
    return () => {
      live = false
    }
  }, [load, push])

  const visible = useMemo(() => {
    return (rows || EMPTY_LIST).filter((row) => {
      if (sideFilter && String(row.sideId) !== sideFilter) return false
      return matches(row.label, query)
    })
  }, [rows, query, sideFilter])

  if (!rows || !meta) return <LoadingState label="Loading choices" />

  const openNew = () => {
    const search = sideFilter ? `?sideId=${sideFilter}` : ''
    navigate(`/standard/enums/${list}/new${search}`)
  }

  return (
    <ExerciseLayout actions={<CreateAction label="New value" onClick={openNew} />}>
      <Stack spacing={1.25}>
        {stickyBack(() => navigate('/standard/enums'))}
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          {meta.label}
        </Typography>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          {meta.sideSpecific ? (
            <TextField select label="Side" value={sideFilter} onChange={(event) => setSideFilter(event.target.value)} size="small" sx={{ minWidth: 180 }}>
              <MenuItem value="">All sides</MenuItem>
              {sides.map((side) => (
                <MenuItem key={side.id} value={String(side.id)}>
                  {side.name}
                </MenuItem>
              ))}
            </TextField>
          ) : null}
          <TextField label="Find a value" value={query} onChange={(event) => setQuery(event.target.value)} fullWidth size="small" />
        </Stack>
        {!rows.length ? (
          <Box sx={{ py: 6, px: 3, textAlign: 'center', border: 1, borderColor: 'divider', borderStyle: 'dashed', borderRadius: 2 }}>
            <Typography variant="h6" sx={{ mb: 2 }}>
              No choices yet
            </Typography>
            <CreateAction label="New value" onClick={openNew} />
          </Box>
        ) : !visible.length ? (
          <Typography variant="body2" color="text.secondary">
            No choices match.
          </Typography>
        ) : (
          visible.map((row) => (
            <EntityCard
              key={row.id}
              title={row.label}
              chip={meta.sideSpecific && row.sideName ? <Chip size="small" variant="outlined" label={row.sideName} /> : null}
              actions={
                <IconAction
                  label="Edit"
                  icon={<EditOutlinedIcon fontSize="small" />}
                  onClick={() => navigate(`/standard/enums/${list}/${row.id}`)}
                />
              }
            />
          ))
        )}
      </Stack>
    </ExerciseLayout>
  )
}

function attrLabel(key) {
  if (key === 'allowedRoleIds') return 'Allowed roles'
  if (key === 'latitude') return 'Latitude'
  if (key === 'longitude') return 'Longitude'
  return key.replace(/([A-Z])/g, ' $1').replace(/^./, (ch) => ch.toUpperCase())
}

function emptyAttr(attr) {
  if (attr.type === 'roleIds') return []
  if (attr.type === 'boolean') return false
  return ''
}

function attrFromRow(attr, row) {
  const raw = row?.[attr.key]
  if (attr.type === 'roleIds') return Array.isArray(raw) ? raw : []
  if (attr.type === 'boolean') return Boolean(raw)
  return raw == null ? '' : String(raw)
}

export function EnumEditorPage() {
  const { list, id: pathId } = useParams()
  const [searchParams] = useSearchParams()
  const isNew = !pathId || pathId === 'new'
  const openedSide = searchParams.get('sideId') || ''
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [meta, setMeta] = useState(null)
  const [sides, setSides] = useState(EMPTY_LIST)
  const [roles, setRoles] = useState(EMPTY_LIST)
  const [label, setLabel] = useState('')
  const [available, setAvailable] = useState(true)
  const [sideId, setSideId] = useState(openedSide)
  const [attrs, setAttrs] = useState({})
  const [errors, setErrors] = useState({})
  const [banner, setBanner] = useState('')

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const lists = (await get('/enums')) || EMPTY_LIST
        const found = lists.find((item) => item.key === list)
        if (!found) {
          push('The list was not found.', 'error')
          navigate('/standard/enums', { replace: true })
          return
        }
        if (!live) return
        const attributes = found.attributes || EMPTY_LIST
        setMeta(found)
        if (found.sideSpecific) {
          const allSides = (await get('/sides')) || EMPTY_LIST
          if (!live) return
          setSides(allSides.filter((side) => side.kind === 'country'))
        }
        if (attributes.some((attr) => attr.type === 'roleIds')) {
          const roleRows = (await get('/roles')) || EMPTY_LIST
          if (!live) return
          setRoles(roleRows)
        }
        const initial = {}
        attributes.forEach((attr) => { initial[attr.key] = emptyAttr(attr) })
        if (!isNew) {
          const row = await get(`/enums/${list}/${pathId}`)
          if (!live) return
          setLabel(row.label || '')
          setAvailable(Boolean(row.active))
          setSideId(row.sideId ? String(row.sideId) : '')
          attributes.forEach((attr) => { initial[attr.key] = attrFromRow(attr, row) })
        }
        setAttrs(initial)
        if (live) setReady(true)
      } catch (error) {
        if (!live) return
        push(error?.message || 'The choice could not be opened.', 'error')
        navigate(`/standard/enums/${list}`, { replace: true })
      }
    })()
    return () => {
      live = false
    }
  }, [isNew, list, navigate, pathId, push])

  const back = () => navigate(`/standard/enums/${list}`)

  const setAttr = (key, value) => setAttrs((current) => ({ ...current, [key]: value }))

  const save = async () => {
    const next = {}
    const attributes = meta?.attributes || EMPTY_LIST
    if (!label.trim()) next.label = 'Enter a label.'
    else if (label.trim().length > 120) next.label = 'Use at most 120 characters.'
    if (meta?.sideSpecific && !sideId) next.sideId = 'Choose a side.'
    const extra = {}
    attributes.forEach((attr) => {
      const raw = attrs[attr.key]
      if (attr.type === 'roleIds') {
        const ids = Array.isArray(raw) ? raw.map(Number).filter((n) => Number.isFinite(n)) : []
        if (attr.required && !ids.length) next[attr.key] = 'Choose at least one role.'
        extra[attr.key] = ids
      } else if (attr.type === 'number') {
        const text = String(raw ?? '').trim()
        if (!text) {
          if (attr.required) next[attr.key] = 'Enter a number.'
          extra[attr.key] = null
        } else {
          const value = Number(text)
          if (!Number.isFinite(value)) next[attr.key] = 'Enter a number.'
          else if (attr.key === 'latitude' && (value < -90 || value > 90)) next[attr.key] = 'Use a value from -90 to 90.'
          else if (attr.key === 'longitude' && (value < -180 || value > 180)) next[attr.key] = 'Use a value from -180 to 180.'
          extra[attr.key] = value
        }
      } else if (attr.type === 'boolean') {
        extra[attr.key] = Boolean(raw)
      } else {
        const text = String(raw ?? '').trim()
        if (attr.required && !text) next[attr.key] = 'Enter a value.'
        extra[attr.key] = text || null
      }
    })
    setErrors(next)
    if (Object.keys(next).length) {
      setBanner('Fix the highlighted fields before saving.')
      return
    }
    setBusy(true)
    setBanner('')
    const body = { label: label.trim(), active: available, ...extra }
    if (meta?.sideSpecific) body.sideId = Number(sideId)
    try {
      if (isNew) {
        const created = await post(`/enums/${list}`, body)
        logger.info('enum.created', { list, id: created?.id })
        push('Choice created.', 'success')
      } else {
        await put(`/enums/${list}/${pathId}`, body)
        logger.info('enum.updated', { list, id: pathId })
        push('Choice saved.', 'success')
      }
      navigate(`/standard/enums/${list}`, { replace: true })
    } catch (error) {
      const fieldErrors = error?.fieldErrors || {}
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors)
      setBanner(error?.message || 'The choice could not be saved.')
      push(error?.message || 'The choice could not be saved.', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!ready || !meta) return <LoadingState label="Opening choice" />

  return (
    <ExerciseLayout>
      <Stack spacing={2.5} sx={{ maxWidth: 560 }}>
        {stickyBack(back, busy)}
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          {meta.label}
        </Typography>
        {banner ? <Alert severity="error">{banner}</Alert> : null}
        <TextField
          label="Label"
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          disabled={busy}
          required
          fullWidth
          error={Boolean(errors.label)}
          helperText={errors.label || ' '}
        />
        {meta.sideSpecific ? (
          <TextField
            select
            label="Side"
            value={sideId}
            onChange={(event) => setSideId(event.target.value)}
            disabled={busy}
            required
            fullWidth
            error={Boolean(errors.sideId)}
            helperText={errors.sideId || ' '}
          >
            {sides.map((side) => (
              <MenuItem key={side.id} value={String(side.id)}>
                {side.name}
              </MenuItem>
            ))}
          </TextField>
        ) : null}
        {(meta.attributes || EMPTY_LIST).map((attr) => {
          const title = attrLabel(attr.key)
          if (attr.type === 'roleIds') {
            return (
              <SearchSelect
                key={attr.key}
                multiple
                label={title}
                options={roles}
                value={attrs[attr.key] || []}
                onChange={(value) => setAttr(attr.key, value)}
                getOptionLabel={(role) => role.name}
                getOptionValue={(role) => role.id}
                required={attr.required}
                disabled={busy}
                error={Boolean(errors[attr.key])}
                helperText={errors[attr.key] || 'Only people holding one of these roles can use this value.'}
              />
            )
          }
          if (attr.type === 'boolean') {
            return (
              <FormControlLabel
                key={attr.key}
                control={<Checkbox checked={Boolean(attrs[attr.key])} onChange={(event) => setAttr(attr.key, event.target.checked)} disabled={busy} />}
                label={title}
              />
            )
          }
          return (
            <TextField
              key={attr.key}
              label={title}
              value={attrs[attr.key] ?? ''}
              onChange={(event) => setAttr(attr.key, event.target.value)}
              disabled={busy}
              required={attr.required}
              fullWidth
              type={attr.type === 'number' ? 'number' : 'text'}
              slotProps={attr.type === 'number' ? { htmlInput: { step: 'any' } } : undefined}
              error={Boolean(errors[attr.key])}
              helperText={errors[attr.key] || ' '}
            />
          )
        })}
        <FormControlLabel
          control={<Checkbox checked={available} onChange={(event) => setAvailable(event.target.checked)} disabled={busy} />}
          label="Available as a choice"
        />
        <Typography variant="caption" color="text.secondary">
          On, this choice appears in dropdowns. Off, it stays here and is left out of those dropdowns. Anything already using it keeps it.
        </Typography>
        <IconAction
          label={busy ? 'Saving…' : isNew ? 'Create value' : 'Save value'}
          icon={<SaveOutlinedIcon fontSize="small" />}
          disabled={busy}
          onClick={save}
          variant="contained"
        />
      </Stack>
    </ExerciseLayout>
  )
}
