import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Box,
  Checkbox,
  FormControlLabel,
  FormHelperText,
  Stack,
  Switch,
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
import { listEnumChoices, sortEnumChoices } from '../../shared/api/enumChoices'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import { FormGrid, FormRow } from '../../shared/ui/FormGrid'
import { EnumChoiceField } from '../../shared/ui/EnumChoiceField'
import { UnitLevelChoiceField } from '../../shared/ui/UnitLevelChoiceField'
import { FunctionalityCodes, hasFunctionality } from '../../shared/auth/functionalityCodes'
import { useSessionStore } from '../session/useSessionStore'
import { sortAlpha } from '../../shared/lib/alphaSort'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { logger } from '../../shared/lib/logger'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { findMatchingSymbol } from '../../shared/icons/symbolMatch'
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
  landResourcesEligible,
  levelsForScope,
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

function listQuery(searchParams) {
  const sideIds = String(searchParams.get('sideIds') || '').split(',').map((id) => id.trim()).filter(Boolean)
  const serviceIds = String(searchParams.get('serviceIds') || '').split(',').map((id) => id.trim()).filter(Boolean)
  return { query: searchParams.get('q') || '', sideIds, serviceIds }
}

function writeListQuery(setSearchParams, { query, sideIds, serviceIds }) {
  const next = new URLSearchParams()
  if (query) next.set('q', query)
  if (sideIds.length) next.set('sideIds', sideIds.join(','))
  if (serviceIds.length) next.set('serviceIds', serviceIds.join(','))
  setSearchParams(next, { replace: true })
}

function createPath(searchParams) {
  const query = searchParams.toString()
  return query ? `/standard/node-types/new?${query}` : '/standard/node-types/new'
}

function listPath(searchParams) {
  const query = searchParams.toString()
  return query ? `/standard/node-types?${query}` : '/standard/node-types'
}

function withStaleChoices(choices, storedIds) {
  const next = [...(choices || [])]
  ;(storedIds || []).forEach((id) => {
    if (!next.some((row) => String(row.id) === String(id))) {
      next.push({ id, label: `#${id} (inactive)`, name: `#${id} (inactive)` })
    }
  })
  return next
}

function NodeTypesList() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const push = useToastStore((state) => state.push)
  const session = useSessionStore((state) => state.session)
  const canAddEnum = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_ENUMS)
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
  const { query, sideIds: filterSideIds, serviceIds: filterServices } = listQuery(searchParams)

  const load = useCallback(async () => {
    try {
      const [types, sideRows, serviceRows] = await Promise.all([
        get('/node-types'),
        get('/sides').catch(() => EMPTY_LIST),
        listEnumChoices('force-service').catch(() => EMPTY_LIST),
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
    () => sortAlpha((rows || []).filter((row) => typeMatchesFilters(row, { sideIds: filterSideIds, services: filterServices, query })), (row) => row.name),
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
          label="Replace Catalogue"
          icon={<FileUploadOutlinedIcon fontSize="small" />}
          disabled={busyCsv}
          color="error"
          onClick={() => setReplaceCsv(true)}
        />
        <IconAction label="Export CSV" icon={<FileDownloadOutlinedIcon fontSize="small" />} disabled={busyCsv || !rows.length} onClick={exportCsv} />
      </Stack>

      <FormRow>
        <TextField
          size="small"
          label="Search"
          value={query}
          onChange={(event) => writeListQuery(setSearchParams, { query: event.target.value, sideIds: filterSideIds, serviceIds: filterServices })}
          fullWidth
        />
        <Box sx={{ minWidth: 0 }}>
          <SearchSelect
            multiple
            size="small"
            label="Sides"
            options={[ALL_SIDES_OPTION, ...sides]}
            value={allMultiDisplayValue(filterSideIds, ALL_SIDES)}
            onChange={(ids) => writeListQuery(setSearchParams, { query, sideIds: resolveAllMultiChange(filterSideIds, ids, ALL_SIDES), serviceIds: filterServices })}
            getOptionLabel={(side) => side.name}
            getOptionValue={(side) => String(side.id)}
          />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <EnumChoiceField
            listKey="force-service"
            multiple
            size="small"
            label="Services"
            options={[ALL_SERVICES_OPTION, ...services]}
            value={allMultiDisplayValue(filterServices, ALL_SERVICES)}
            onChange={(codes) => writeListQuery(setSearchParams, { query, sideIds: filterSideIds, serviceIds: resolveAllMultiChange(filterServices, codes, ALL_SERVICES) })}
            getOptionLabel={(row) => row.label}
            getOptionValue={(row) => String(row.id ?? row.code)}
            canAdd={canAddEnum}
            onAdded={(created) => setServices((current) => (
              current.some((row) => String(row.id) === String(created.id)) ? current : sortEnumChoices([...current, created])
            ))}
          />
        </Box>
      </FormRow>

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
          <CreateAction label="Create Node Type" onClick={() => navigate(createPath(searchParams))} />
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
                  <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => navigate(`/standard/node-types/${row.id}${searchParams.toString() ? `?${searchParams}` : ''}`)} />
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
  const [searchParams] = useSearchParams()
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
  const [levelCatalog, setLevelCatalog] = useState(EMPTY_LIST)
  const [levelsReady, setLevelsReady] = useState(false)
  const [levelsEmpty, setLevelsEmpty] = useState(false)
  const [levelsTick, setLevelsTick] = useState(0)
  const levels = useMemo(
    () => sortAlpha(levelsForScope(levelCatalog, sideIds, serviceCodes), (row) => row.name),
    [levelCatalog, sideIds, serviceCodes],
  )
  const session = useSessionStore((state) => state.session)
  const canAddEnum = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_ENUMS)
  const [root, setRoot] = useState(false)
  const [landUnitResources, setLandUnitResources] = useState(true)
  const [servicesReady, setServicesReady] = useState(false)
  const [existingFields, setExistingFields] = useState([])
  const parentCodes = EMPTY_LIST
  const iconManual = useRef(false)
  const iconLookup = useRef(0)
  const [iconTick, setIconTick] = useState(0)

  const applyRow = useCallback((row) => {
    const form = formFromProperties(row?.properties)
    setCode(row?.code || '')
    setName(row?.name || '')
    setDescription(row?.description || '')
    setIconPath(row?.iconPath || '')
    iconManual.current = Boolean(row?.iconPath)
    setSideIds(form.sideIds)
    setServiceCodes(form.serviceCodes)
    setLevelId(form.levelId || '')
    setRoot(Boolean(form.root))
    setLandUnitResources(form.landUnitResources !== false)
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
      const servicesPromise = listEnumChoices('force-service')
        .then((rows) => {
          if (!live) return
          setServices(Array.isArray(rows) ? rows : EMPTY_LIST)
          setServicesReady(true)
        })
        .catch(() => {
          if (!live) return
          setServices(EMPTY_LIST)
          setServicesReady(true)
        })
      try {
        if (isNew) {
          await Promise.all([cataloguePromise, sidesPromise, servicesPromise])
          if (live) {
            const preSides = listQuery(searchParams).sideIds
            const preServices = listQuery(searchParams).serviceIds
            setExistingFields([])
            setRoot(false)
            setLandUnitResources(true)
            setSideIds(preSides)
            setServiceCodes(preServices)
            iconManual.current = false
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
        navigate(listPath(searchParams), { replace: true })
      }
    })()
    return () => {
      live = false
    }
  }, [id, isNew, navigate, push, applyRow, searchParams])

  // Level choices follow the selected side and Force service as soon as those checkboxes change.
  useEffect(() => {
    let live = true
    get('/unit-level-types').catch(() => EMPTY_LIST).then((rows) => {
      if (!live) return
      const catalog = Array.isArray(rows) ? rows : EMPTY_LIST
      setLevelCatalog(catalog)
      setLevelsEmpty(!catalog.length)
      setLevelsReady(true)
    })
    return () => {
      live = false
    }
  }, [levelsTick])

  useEffect(() => {
    if (!levelsReady || !levelId) return
    if (!levels.some((row) => String(row.id) === String(levelId))) setLevelId('')
  }, [levelsReady, levels, levelId])

  useEffect(() => {
    const again = () => setIconTick((tick) => tick + 1)
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [])

  // Suggest a Symbols file while the icon is empty or was chosen by this lookup.
  useEffect(() => {
    if (!ready || !sidesReady || iconManual.current) return undefined
    const ticket = ++iconLookup.current
    const timer = setTimeout(() => {
      findMatchingSymbol({ name, sideIds, sides }).then((path) => {
        if (ticket !== iconLookup.current || iconManual.current) return
        setIconPath(path || '')
      })
    }, 250)
    return () => {
      clearTimeout(timer)
    }
  }, [ready, sidesReady, name, sideIds, sides, iconPath, iconTick])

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
      servicesReady,
      knownServiceIds: services.map((row) => row.id),
      levelsReady,
      levelsEmpty,
      levelChoices: levels,
    }),
    [code, name, description, iconPath, root, parentCodes, sideIds, serviceCodes, levelId, catalogue, isNew, id, catalogueState, sidesReady, sides, servicesReady, services, levelsReady, levelsEmpty, levels],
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
      push('Fix The Highlighted Fields Before Saving.', 'error')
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
          landUnitResources,
        }),
      }
      if (isNew) {
        const created = await post('/node-types', body)
        logger.info('node_type.admin_saved', { nodeTypeId: created.id, code: created.code })
        push('Node type created.', 'success')
        navigate(listPath(searchParams), { replace: true })
      } else {
        await put(`/node-types/${id}`, body)
        logger.info('node_type.admin_saved', { nodeTypeId: id, code: body.code })
        push('Node type saved.', 'success')
        navigate(listPath(searchParams), { replace: true })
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
    setDeleting(true)
  }

  const confirmDelete = async () => {
    setBusyDelete(true)
    try {
      await del(`/node-types/${id}`)
      push('Node type removed.', 'success')
      navigate(listPath(searchParams))
    } catch (error) {
      push(error?.message || 'The node type could not be removed.', 'error')
      setDeleting(false)
    } finally {
      setBusyDelete(false)
    }
  }

  if (!ready) return <LoadingState label="Opening node type" />

  return (
    <Stack ref={formRef} spacing={1.5} sx={{ width: '100%', maxWidth: 'none' }}>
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
      <StickyBack title={formModeTitle('Node Type', isNew)} onClick={() => navigate(listPath(searchParams))} disabled={busy || busyDelete} />

      <FormGrid columns={2}>
        <Box sx={{ minWidth: 0, width: '100%' }}>
          <SearchSelect
            multiple
            size="small"
            label="Sides"
            options={[ALL_SIDES_OPTION, ...withStaleChoices(sides, sideIds).map((side) => ({ ...side, name: side.name || side.label }))]}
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
          <EnumChoiceField
            listKey="force-service"
            multiple
            size="small"
            label="Services"
            options={[ALL_SERVICES_OPTION, ...withStaleChoices(services, serviceCodes)]}
            value={allMultiDisplayValue(serviceCodes, ALL_SERVICES)}
            onChange={(codes) => {
              noteEdit()
              setServiceCodes(resolveAllMultiChange(serviceCodes, codes, ALL_SERVICES))
            }}
            getOptionLabel={(row) => row.label}
            getOptionValue={(row) => String(row.id ?? row.code)}
            error={Boolean(servicesError)}
            helperText={servicesError || (services.length ? ' ' : 'No Force services yet. All Services still works.')}
            canAdd={canAddEnum}
            onAdded={(created) => setServices((current) => (
              current.some((row) => String(row.id) === String(created.id)) ? current : sortEnumChoices([...current, created])
            ))}
          />
        </Box>
      </FormGrid>
      <FormGrid columns={2}>
        <Box sx={{ minWidth: 0, width: '100%' }}>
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
          <UnitLevelChoiceField
            size="small"
            label="Level"
            required
            options={levels}
            value={levelId}
            onChange={(value) => {
              noteEdit()
              setLevelId(value == null || value === '' ? '' : String(value))
            }}
            error={Boolean(levelError)}
            helperText={levelError || ' '}
            noOptionsText={levelsEmpty ? 'Create a Unit Level Type first.' : 'No levels for this side and Force service.'}
            canAdd={canAddEnum}
            defaultSideIds={sideIds}
            defaultServiceIds={serviceCodes}
            onAdded={(created) => {
              setLevelCatalog((current) => (
                current.some((row) => String(row.id) === String(created.id)) ? current : [...current, created]
              ))
              setLevelsEmpty(false)
              setLevelsTick((tick) => tick + 1)
            }}
          />
        </Box>
      </FormGrid>
      <FormControlLabel
        control={<Switch checked={root} onChange={(event) => { noteEdit(); setRoot(event.target.checked) }} />}
        label="Root Type"
      />
      {landResourcesEligible(serviceCodes, services) ? (
        <FormControlLabel
          control={(
            <Checkbox
              checked={landUnitResources}
              onChange={(event) => { noteEdit(); setLandUnitResources(event.target.checked) }}
            />
          )}
          label="Has Land Unit Resources"
        />
      ) : null}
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
        <IconField
          value={iconPath}
          sideId={sideIds.length === 1 ? sideIds[0] : null}
          onChange={(value) => {
            noteEdit()
            iconManual.current = Boolean(value)
            setIconPath(value)
          }}
        />
        {errors.iconPath ? <FormHelperText error>{errors.iconPath}</FormHelperText> : null}
      </Box>

      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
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
  const [searchParams] = useSearchParams()
  return (
    <ExerciseLayout
      actions={<CreateAction label="Create Node Type" onClick={() => navigate(createPath(searchParams))} />}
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
