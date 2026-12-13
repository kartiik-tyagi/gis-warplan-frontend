import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Box,
  Chip,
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
import { clearEnumListMetaCache, listEnumDefs } from '../../shared/api/enumChoices'
import { get, post, put } from '../../shared/api/http'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { logger } from '../../shared/lib/logger'
import { LoadingState } from '../../shared/ui/LoadingState'
import { EnumValueFields } from '../../shared/ui/EnumValueFields'
import { attrFromRow, initialAttrs, needsRoles, validateEnumWrite } from '../../shared/ui/enumForm'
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
        const listed = (await listEnumDefs()) || EMPTY_LIST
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
    const lists = (await listEnumDefs()) || EMPTY_LIST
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
        const lists = (await listEnumDefs()) || EMPTY_LIST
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
        let roleRows = EMPTY_LIST
        if (needsRoles(attributes)) {
          roleRows = (await get('/roles')) || EMPTY_LIST
          if (!live) return
          setRoles(roleRows)
        }
        if (!isNew) {
          const row = await get(`/enums/${list}/${pathId}`)
          if (!live) return
          setLabel(row.label || '')
          setAvailable(Boolean(row.active))
          setSideId(row.sideId ? String(row.sideId) : '')
          const initial = {}
          attributes.forEach((attr) => { initial[attr.key] = attrFromRow(attr, row) })
          setAttrs(initial)
        } else {
          setAttrs(initialAttrs(attributes, { roles: roleRows }))
        }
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

  const save = async () => {
    const { errors: next, body } = validateEnumWrite({
      label,
      active: available,
      sideId,
      attrs,
      sideSpecific: meta?.sideSpecific,
      attributes: meta?.attributes || EMPTY_LIST,
    })
    setErrors(next)
    if (Object.keys(next).length) {
      setBanner('Fix the highlighted fields before saving.')
      return
    }
    setBusy(true)
    setBanner('')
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
      clearEnumListMetaCache()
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
        <EnumValueFields
          meta={meta}
          label={label}
          onLabelChange={setLabel}
          sideId={sideId}
          onSideChange={setSideId}
          sides={sides}
          attrs={attrs}
          onAttrChange={(key, value) => setAttrs((current) => ({ ...current, [key]: value }))}
          roles={roles}
          active={available}
          onActiveChange={setAvailable}
          showActive
          errors={errors}
          disabled={busy}
        />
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
