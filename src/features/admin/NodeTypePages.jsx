import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Alert,
  Box,
  FormHelperText,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import FileUploadOutlinedIcon from '@mui/icons-material/FileUploadOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import { CreateAction } from '../../shared/ui/CreateAction'
import { EntityCard } from '../../shared/ui/EntityCard'
import { IconAction } from '../../shared/ui/IconAction'
import { del, get, httpBlob, post, postForm, put } from '../../shared/api/http'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { logger } from '../../shared/lib/logger'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { IconField, IconPreview } from '../../shared/ui/IconPicker'
import { LoadingState } from '../../shared/ui/LoadingState'
import { formModeTitle, StickyBack } from '../../shared/ui/StickyBack'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { useToastStore } from '../feedback/useToastStore'
import {
  ALL_SERVICES,
  ALL_SERVICES_OPTION,
  ALL_SIDES,
  ALL_SIDES_OPTION,
  LIMITS,
  allMultiDisplayValue,
  firstError,
  formFromProperties,
  holdersOf,
  propertiesFromForm,
  resolveAllMultiChange,
  typeMatchesFilters,
  unmappedErrors,
  validateNodeType,
} from './nodeTypeForm'

const PROTECTED_CODES = new Set(['SIDE', 'ALLIANCE'])

function isProtectedCode(code) {
  return PROTECTED_CODES.has(String(code || '').toUpperCase())
}

function NodeTypesList() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const fileRef = useRef(null)
  const [rows, setRows] = useState(null)
  const [sides, setSides] = useState(EMPTY_LIST)
  const [services, setServices] = useState(EMPTY_LIST)
  const [deleting, setDeleting] = useState(null)
  const [busyDelete, setBusyDelete] = useState(false)
  const [busyCsv, setBusyCsv] = useState(false)
  const [importError, setImportError] = useState('')
  const [replaceCsv, setReplaceCsv] = useState(false)
  const [pendingReplace, setPendingReplace] = useState(false)
  const [filterSideIds, setFilterSideIds] = useState([])
  const [filterServices, setFilterServices] = useState([])
  const [query, setQuery] = useState('')

  const load = useCallback(async () => {
    try {
      const [types, sideRows, serviceRows] = await Promise.all([
        get('/node-types'),
        get('/sides').catch(() => EMPTY_LIST),
        get('/enums/services/choices').catch(() => EMPTY_LIST),
      ])
      setRows(types || EMPTY_LIST)
      setSides((Array.isArray(sideRows) ? sideRows : EMPTY_LIST).filter((side) => side.kind === 'side'))
      setServices(Array.isArray(serviceRows) ? serviceRows : EMPTY_LIST)
    } catch (error) {
      setRows(EMPTY_LIST)
      push(error?.message || 'Node types could not be loaded.', 'error')
    }
  }, [push])

  useEffect(() => {
    load()
  }, [load])

  const visible = useMemo(
    () => (rows || []).filter((row) => typeMatchesFilters(row, { sideIds: filterSideIds, services: filterServices, query })),
    [rows, filterSideIds, filterServices, query],
  )

  const confirmDelete = async () => {
    if (!deleting) return
    setBusyDelete(true)
    try {
      await del(`/node-types/${deleting.id}`)
      push('Node type removed.', 'success')
      setDeleting(null)
      await load()
    } catch (error) {
      push(error?.message || 'The node type could not be removed.', 'error')
    } finally {
      setBusyDelete(false)
    }
  }

  const askDelete = (row) => {
    const holders = holdersOf(rows, row)
    if (holders.length) {
      const names = holders.map((holder) => holder.name).join(', ')
      push(`${names} still lists “${row.name}” as an allowed parent. Edit ${holders.length === 1 ? 'that node type' : 'those node types'} first.`, 'error')
      return
    }
    setDeleting(row)
  }

  const exportCsv = async () => {
    setBusyCsv(true)
    setImportError('')
    try {
      const blob = await httpBlob('/node-types/export', { accept: 'text/csv' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'node-types.csv'
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      push(error?.message || 'The CSV could not be exported.', 'error')
    } finally {
      setBusyCsv(false)
    }
  }

  const importCsv = async (file) => {
    if (!file) return
    const replace = pendingReplace
    setPendingReplace(false)
    setBusyCsv(true)
    setImportError('')
    try {
      const form = new FormData()
      form.append('file', file)
      const result = await postForm('/node-types/import', form, { query: replace ? { replace: true } : undefined })
      const created = result?.created ?? 0
      const updated = result?.updated ?? 0
      const deleted = result?.deleted ?? 0
      push(
        replace
          ? `Replaced catalogue: ${created} new, ${updated} updated, ${deleted} removed.`
          : `Imported ${created} new and updated ${updated}.`,
        'success',
      )
      await load()
    } catch (error) {
      const details = Object.entries(error?.fieldErrors || {}).map(([key, message]) => `${key}: ${message}`)
      setImportError([error?.message, ...details].filter(Boolean).join('\n'))
      push(error?.message || 'The CSV could not be imported.', 'error')
    } finally {
      setBusyCsv(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  if (!rows) return <LoadingState label="Loading node types" />

  return (
    <Stack spacing={1.25}>
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          hidden
          onChange={(event) => importCsv(event.target.files?.[0])}
        />
        <IconAction
          label={busyCsv ? 'Working…' : 'Import CSV'}
          icon={<FileUploadOutlinedIcon fontSize="small" />}
          disabled={busyCsv}
          onClick={() => {
            setPendingReplace(false)
            fileRef.current?.click()
          }}
        />
        <IconAction
          label="Replace catalogue"
          icon={<FileUploadOutlinedIcon fontSize="small" />}
          disabled={busyCsv}
          color="error"
          onClick={() => setReplaceCsv(true)}
        />
        <IconAction label="Export CSV" icon={<FileDownloadOutlinedIcon fontSize="small" />} disabled={busyCsv || !rows.length} onClick={exportCsv} />
      </Stack>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        <TextField
          size="small"
          label="Search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          sx={{ minWidth: { sm: 200 }, flex: 1 }}
        />
        <Box sx={{ minWidth: { sm: 220 }, flex: 1 }}>
          <SearchSelect
            multiple
            size="small"
            label="Sides"
            options={[ALL_SIDES_OPTION, ...sides]}
            value={allMultiDisplayValue(filterSideIds, ALL_SIDES)}
            onChange={(ids) => setFilterSideIds(resolveAllMultiChange(filterSideIds, ids, ALL_SIDES))}
            getOptionLabel={(side) => side.name}
            getOptionValue={(side) => String(side.id)}
          />
        </Box>
        <Box sx={{ minWidth: { sm: 180 }, flex: 1 }}>
          <SearchSelect
            multiple
            size="small"
            label="Services"
            options={[ALL_SERVICES_OPTION, ...services]}
            value={allMultiDisplayValue(filterServices, ALL_SERVICES)}
            onChange={(codes) => setFilterServices(resolveAllMultiChange(filterServices, codes, ALL_SERVICES))}
            getOptionLabel={(row) => row.label}
            getOptionValue={(row) => String(row.id ?? row.code)}
          />
        </Box>
      </Stack>

      {importError ? (
        <Alert severity="error" sx={{ whiteSpace: 'pre-wrap' }}>
          {importError}
        </Alert>
      ) : null}
      {!rows.length ? (
        <Box
          sx={{
            py: 6,
            px: 3,
            textAlign: 'center',
            border: 1,
            borderColor: 'divider',
            borderStyle: 'dashed',
            borderRadius: 2,
          }}
        >
          <Typography variant="h6" sx={{ mb: 2 }}>
            No Node Types Yet
          </Typography>
          <CreateAction label="Create Node Type" onClick={() => navigate('/standard/node-types/new')} />
        </Box>
      ) : !visible.length ? (
        <Typography color="text.secondary">No node types match these filters.</Typography>
      ) : (
        <Stack spacing={0.75}>
          {visible.map((row) => (
            <EntityCard
              key={row.id}
              title={row.name}
              leading={row.iconPath ? <IconPreview path={row.iconPath} size={20} /> : null}
              actions={
                <>
                  <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => navigate(`/standard/node-types/${row.id}`)} />
                  {isProtectedCode(row.code) ? null : (
                    <IconAction label="Remove" icon={<DeleteOutlinedIcon fontSize="small" />} color="error" disabled={busyDelete} onClick={() => askDelete(row)} />
                  )}
                </>
              }
            />
          ))}
        </Stack>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Remove Node Type"
        message={
          deleting
            ? `Remove “${deleting.name}”? ORBAT nodes of this type are deleted. Users seated on those nodes lose that seat.`
            : ''
        }
        confirmLabel="Remove"
        busy={busyDelete}
        onClose={() => {
          if (!busyDelete) setDeleting(null)
        }}
        onConfirm={confirmDelete}
      />
      <ConfirmDialog
        open={replaceCsv}
        title="Replace Node Type Catalogue"
        message="Import the CSV as the full catalogue. Types not in the file are deleted (except Side and Alliance). ORBAT nodes of those types are removed, and users seated on them lose that seat."
        confirmLabel="Choose CSV"
        busy={busyCsv}
        onClose={() => {
          if (!busyCsv) setReplaceCsv(false)
        }}
        onConfirm={() => {
          setReplaceCsv(false)
          setPendingReplace(true)
          fileRef.current?.click()
        }}
      />
    </Stack>
  )
}

function NodeTypeEditor() {
  const { id } = useParams()
  const isNew = !id || id === 'new'
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const formRef = useRef(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [banner, setBanner] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [serverErrors, setServerErrors] = useState({})
  const [errorTick, setErrorTick] = useState(0)
  const [deleting, setDeleting] = useState(false)
  const [busyDelete, setBusyDelete] = useState(false)
  const [catalogue, setCatalogue] = useState([])
  const [catalogueState, setCatalogueState] = useState('loading')
  const [sides, setSides] = useState(EMPTY_LIST)
  const [sidesReady, setSidesReady] = useState(false)
  const [services, setServices] = useState(EMPTY_LIST)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [iconPath, setIconPath] = useState('')
  const [sideIds, setSideIds] = useState([])
  const [serviceCodes, setServiceCodes] = useState([])
  const [levelId, setLevelId] = useState('')
  const [levels, setLevels] = useState(EMPTY_LIST)
  const [existingFields, setExistingFields] = useState([])
  // Root Type and Orbatted To are not shown or saved in this form: node types created here are non-root with no parent scope.
  const root = false
  const parentCodes = EMPTY_LIST

  const applyRow = useCallback((row) => {
    const form = formFromProperties(row?.properties)
    setCode(row?.code || '')
    setName(row?.name || '')
    setDescription(row?.description || '')
    setIconPath(row?.iconPath || '')
    setSideIds(form.sideIds)
    setServiceCodes(form.serviceCodes)
    setLevelId(form.levelId || '')
    setExistingFields(Array.isArray(row?.properties?.fields) ? row.properties.fields : [])
  }, [])

  useEffect(() => {
    let live = true
    setReady(false)
    setSubmitted(false)
    setBanner('')
    setServerErrors({})
    ;(async () => {
      const cataloguePromise = get('/node-types')
        .then((rows) => {
          if (!live) return
          setCatalogue(rows || EMPTY_LIST)
          setCatalogueState('ready')
        })
        .catch((error) => {
          if (!live) return
          setCatalogue(EMPTY_LIST)
          setCatalogueState('error')
          push(error?.message || 'Node types could not be loaded.', 'error')
        })
      const sidesPromise = get('/sides')
        .then((rows) => {
          if (!live) return
          setSides((Array.isArray(rows) ? rows : EMPTY_LIST).filter((side) => side.kind === 'side'))
          setSidesReady(true)
        })
        .catch(() => {
          if (!live) return
          setSides(EMPTY_LIST)
          setSidesReady(true)
        })
      const servicesPromise = get('/enums/services/choices')
        .then((rows) => {
          if (live) setServices(Array.isArray(rows) ? rows : EMPTY_LIST)
        })
        .catch(() => {
          if (live) setServices(EMPTY_LIST)
        })
      try {
        if (isNew) {
          await Promise.all([cataloguePromise, sidesPromise, servicesPromise])
          if (live) {
            setExistingFields([])
            setReady(true)
          }
          return
        }
        const row = await get(`/node-types/${id}`)
        await Promise.all([cataloguePromise, sidesPromise, servicesPromise])
        if (!live) return
        applyRow(row)
        setReady(true)
      } catch (error) {
        if (!live) return
        push(error?.message || 'The node type could not be opened.', 'error')
        navigate('/standard/node-types', { replace: true })
      }
    })()
    return () => {
      live = false
    }
  }, [id, isNew, navigate, push, applyRow])

  // Level choices follow the selected side/service scope (empty scope = all), matching the backend filter.
  useEffect(() => {
    let live = true
    const params = new URLSearchParams()
    sideIds.forEach((sideId) => {
      if (sideId != null && String(sideId) !== '') params.append('sideIds', String(sideId))
    })
    serviceCodes.forEach((codeValue) => {
      if (codeValue) params.append('services', String(codeValue))
    })
    const query = params.toString()
    get(`/unit-level-types/choices${query ? `?${query}` : ''}`)
      .then((rows) => {
        if (live) setLevels(Array.isArray(rows) ? rows : EMPTY_LIST)
      })
      .catch(() => {
        if (live) setLevels(EMPTY_LIST)
      })
    return () => {
      live = false
    }
  }, [sideIds, serviceCodes])

  const draft = useMemo(
    () => ({
      code,
      name,
      description,
      iconPath,
      root,
      parentCodes,
      sideIds,
      serviceCodes,
      levelId,
      catalogue,
      currentId: isNew ? null : id,
      catalogueReady: catalogueState === 'ready',
      isNew,
      sidesReady,
      knownSideIds: sides.map((side) => side.id),
    }),
    [code, name, description, iconPath, root, parentCodes, sideIds, serviceCodes, levelId, catalogue, isNew, id, catalogueState, sidesReady, sides],
  )
  const liveErrors = useMemo(() => (submitted ? validateNodeType(draft) : {}), [submitted, draft])
  const errors = submitted ? { ...serverErrors, ...liveErrors } : serverErrors
  const loose = unmappedErrors(errors)
  const alertText = Object.keys(errors).length
    ? 'Fix the highlighted fields before saving.'
    : banner

  useEffect(() => {
    if (!errorTick) return
    const node = formRef.current?.querySelector('[aria-invalid="true"]')
    if (node) {
      node.scrollIntoView({ block: 'center', behavior: 'smooth' })
      node.focus?.({ preventScroll: true })
      return
    }
    formRef.current?.querySelector('[data-field-error="true"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [errorTick])

  const noteEdit = () => setServerErrors({})

  const sidesError = firstError(errors, 'properties.sides')
  const servicesError = firstError(errors, 'properties.services')
  const levelError = firstError(errors, 'properties.level')

  const reveal = () => setErrorTick((tick) => tick + 1)

  const save = async () => {
    setSubmitted(true)
    setBanner('')
    setServerErrors({})
    const nextErrors = validateNodeType(draft)
    if (Object.keys(nextErrors).length) {
      push('Fix the highlighted fields before saving.', 'error')
      reveal()
      return
    }
    setBusy(true)
    try {
      const body = {
        code: isNew ? '' : code.trim(),
        name: name.trim(),
        description: description.trim(),
        iconPath: iconPath || null,
        properties: propertiesFromForm({
          root,
          parentCodes,
          sideIds,
          serviceCodes,
          levelId,
          existingFields,
        }),
      }
      if (isNew) {
        const created = await post('/node-types', body)
        logger.info('node_type.admin_saved', { nodeTypeId: created.id, code: created.code })
        push('Node type created.', 'success')
        navigate('/standard/node-types', { replace: true })
      } else {
        await put(`/node-types/${id}`, body)
        logger.info('node_type.admin_saved', { nodeTypeId: id, code: body.code })
        push('Node type saved.', 'success')
        navigate('/standard/node-types', { replace: true })
      }
    } catch (error) {
      const fieldErrors = error?.fieldErrors || {}
      if (Object.keys(fieldErrors).length) setServerErrors(fieldErrors)
      else if (/already exists/i.test(error?.message || '')) setServerErrors({ code: 'A node type with this code already exists.' })
      setBanner(error?.message || 'The node type could not be saved.')
      push(error?.message || 'The node type could not be saved.', 'error')
      reveal()
    } finally {
      setBusy(false)
    }
  }

  const askDelete = () => {
    const holders = holdersOf(catalogue, { id: Number(id), code: code.trim().toUpperCase() })
    if (holders.length) {
      const names = holders.map((holder) => holder.name).join(', ')
      push(`${names} still lists this type as an allowed parent. Edit ${holders.length === 1 ? 'that node type' : 'those node types'} first.`, 'error')
      return
    }
    setDeleting(true)
  }

  const confirmDelete = async () => {
    setBusyDelete(true)
    try {
      await del(`/node-types/${id}`)
      push('Node type removed.', 'success')
      navigate('/standard/node-types')
    } catch (error) {
      push(error?.message || 'The node type could not be removed.', 'error')
      setDeleting(false)
    } finally {
      setBusyDelete(false)
    }
  }

  if (!ready) return <LoadingState label="Opening node type" />

  return (
    <Stack ref={formRef} spacing={1.5} sx={{ maxWidth: 560 }}>
      {alertText ? (
        <Alert severity="error">
          {alertText}
          {loose.length ? (
            <Box component="ul" sx={{ mt: 1, mb: 0, pl: 2.5 }}>
              {loose.map(([key, message]) => (
                <li key={key}>{message}</li>
              ))}
            </Box>
          ) : null}
        </Alert>
      ) : null}
      <StickyBack title={formModeTitle('Node Type', isNew)} onClick={() => navigate('/standard/node-types')} disabled={busy || busyDelete} />

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} useFlexGap sx={{ alignItems: { sm: 'flex-start' } }}>
        <Box sx={{ flex: 1, minWidth: 0, width: '100%' }}>
          <SearchSelect
            multiple
            size="small"
            label="Sides"
            options={[ALL_SIDES_OPTION, ...sides]}
            value={allMultiDisplayValue(sideIds, ALL_SIDES)}
            onChange={(ids) => {
              noteEdit()
              setSideIds(resolveAllMultiChange(sideIds, ids, ALL_SIDES))
            }}
            getOptionLabel={(side) => side.name}
            getOptionValue={(side) => String(side.id)}
            error={Boolean(sidesError)}
            helperText={sidesError || ' '}
            noOptionsText="No sides"
          />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0, width: '100%' }}>
          <SearchSelect
            multiple
            size="small"
            label="Services"
            options={[ALL_SERVICES_OPTION, ...services]}
            value={allMultiDisplayValue(serviceCodes, ALL_SERVICES)}
            onChange={(codes) => {
              noteEdit()
              setServiceCodes(resolveAllMultiChange(serviceCodes, codes, ALL_SERVICES))
            }}
            getOptionLabel={(row) => row.label}
            getOptionValue={(row) => String(row.id ?? row.code)}
            error={Boolean(servicesError)}
            helperText={servicesError || ' '}
          />
        </Box>
      </Stack>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} useFlexGap sx={{ alignItems: { sm: 'flex-start' } }}>
        <Box sx={{ flex: 1, minWidth: 0, width: '100%' }}>
          <TextField
            label="Name"
            value={name}
            onChange={(event) => {
              noteEdit()
              setName(event.target.value)
            }}
            fullWidth
            required
            size="small"
            error={Boolean(errors.name)}
            helperText={errors.name || ' '}
            slotProps={{ htmlInput: { maxLength: LIMITS.name } }}
          />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0, width: '100%' }}>
          <SearchSelect
            size="small"
            label="Level"
            clearLabel="None"
            options={levels}
            value={levelId}
            onChange={(value) => {
              noteEdit()
              setLevelId(value == null || value === '' ? '' : String(value))
            }}
            getOptionLabel={(row) => row.name}
            getOptionValue={(row) => String(row.id)}
            error={Boolean(levelError)}
            helperText={levelError || ' '}
            noOptionsText="No levels for this scope"
          />
        </Box>
      </Stack>
      {isNew ? null : (
        <TextField
          label="Code"
          value={code}
          fullWidth
          size="small"
          required
          disabled
          error={Boolean(errors.code)}
          helperText={errors.code || ' '}
        />
      )}
      <TextField
        label="Description"
        value={description}
        onChange={(event) => {
          noteEdit()
          setDescription(event.target.value)
        }}
        fullWidth
        size="small"
        multiline
        minRows={2}
        error={Boolean(errors.description)}
        helperText={errors.description || ' '}
        slotProps={{ htmlInput: { maxLength: LIMITS.description } }}
      />
      <Box>
        <IconField value={iconPath} onChange={(value) => { noteEdit(); setIconPath(value) }} />
        {errors.iconPath ? <FormHelperText error>{errors.iconPath}</FormHelperText> : null}
      </Box>

      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        {!isNew && !isProtectedCode(code) ? (
          <IconAction label="Remove" icon={<DeleteOutlinedIcon fontSize="small" />} color="error" disabled={busy || busyDelete} onClick={askDelete} />
        ) : null}
        <IconAction
          label={busy ? 'Saving…' : isNew ? 'Create Node Type' : 'Save Node Type'}
          icon={<SaveOutlinedIcon fontSize="small" />}
          disabled={busy || busyDelete}
          onClick={save}
          variant="contained"
        />
      </Stack>

      <ConfirmDialog
        open={deleting}
        title="Remove Node Type"
        message="Remove this node type? This cannot be undone."
        confirmLabel="Remove"
        busy={busyDelete}
        onClose={() => {
          if (!busyDelete) setDeleting(false)
        }}
        onConfirm={confirmDelete}
      />
    </Stack>
  )
}

export function NodeTypesListPage() {
  const navigate = useNavigate()
  return (
    <ExerciseLayout
      actions={<CreateAction label="Create Node Type" onClick={() => navigate('/standard/node-types/new')} />}
    >
      <NodeTypesList />
    </ExerciseLayout>
  )
}

export function NodeTypeEditorPage() {
  return (
    <ExerciseLayout>
      <NodeTypeEditor />
    </ExerciseLayout>
  )
}
