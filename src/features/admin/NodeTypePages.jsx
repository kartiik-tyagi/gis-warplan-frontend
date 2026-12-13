import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Alert,
  Autocomplete,
  Box,
  FormControlLabel,
  FormHelperText,
  IconButton,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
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
import { HeadingRow } from '../../shared/ui/HeadingRow'
import { formModeTitle, StickyBack } from '../../shared/ui/StickyBack'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { useToastStore } from '../feedback/useToastStore'
import {
  LIMITS,
  attributeKey,
  blankAttribute,
  commitOptions,
  firstError,
  formFromProperties,
  holdersOf,
  optionLabel,
  propertiesFromForm,
  unmappedErrors,
  validateNodeType,
} from './nodeTypeForm'

function Section({ title, children, error }) {
  return (
    <Box
      data-field-error={error ? 'true' : undefined}
      sx={{
        border: 1,
        borderColor: error ? 'error.main' : 'divider',
        borderRadius: 2,
        bgcolor: 'background.paper',
        overflow: 'hidden',
      }}
    >
      <HeadingRow>
        <Typography variant="subtitle1">{title}</Typography>
      </HeadingRow>
      <Box sx={{ p: { xs: 1.5, sm: 2 } }}>{children}</Box>
    </Box>
  )
}

const PROTECTED_CODES = new Set(['SIDE', 'ALLIANCE'])

function isProtectedCode(code) {
  return PROTECTED_CODES.has(String(code || '').toUpperCase())
}

function AttributeRow({ field, index, count, errors, onChange, onMove, onRemove }) {
  const prefix = `properties.fields[${index}]`
  const keyError = errors[`${prefix}.key`] || ''
  const labelError = errors[`${prefix}.label`] || ''
  const typeError = errors[`${prefix}.type`] || ''
  const optionError = firstError(errors, `${prefix}.options`)
  const cardError = Boolean(keyError || labelError || typeError || optionError || errors[prefix])

  const setLabel = (label) => {
    const patch = { label }
    if (!field.keyTouched) patch.key = attributeKey(label)
    onChange(patch)
  }

  const setOptions = (rawList) => {
    const next = commitOptions(rawList)
    onChange({ options: next.options, optionWarning: next.warning })
  }

  return (
    <Box
      data-field-error={cardError ? 'true' : undefined}
      sx={{
        border: 1,
        borderColor: cardError ? 'error.main' : 'divider',
        borderRadius: 1.5,
        bgcolor: 'background.default',
        overflow: 'hidden',
      }}
    >
      <HeadingRow sx={{ minHeight: 36 }}>
        <Typography variant="body2" sx={{ flex: 1 }}>
          Attribute {index + 1}
        </Typography>
        <Tooltip title="Move up">
          <span>
            <IconButton aria-label={`Move attribute ${index + 1} up`} size="small" disabled={index === 0} onClick={() => onMove(index, -1)}>
              <ArrowUpwardIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="Move down">
          <span>
            <IconButton
              aria-label={`Move attribute ${index + 1} down`}
              size="small"
              disabled={index === count - 1}
              onClick={() => onMove(index, 1)}
            >
              <ArrowDownwardIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="Remove attribute">
          <IconButton aria-label={`Remove attribute ${index + 1}`} size="small" color="error" onClick={() => onRemove(field.localId)}>
            <DeleteOutlinedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </HeadingRow>
      <Box sx={{ p: 1.5 }}>
      <Box
        sx={{
          display: 'grid',
          gap: 1.25,
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
        }}
      >
        <TextField
          id={`attribute-label-${field.localId}`}
          size="small"
          label="Label"
          value={field.label}
          required
          error={Boolean(labelError)}
          helperText={labelError || ' '}
          slotProps={{ htmlInput: { maxLength: LIMITS.label } }}
          onChange={(event) => setLabel(event.target.value)}
        />
        <TextField
          size="small"
          label="Key"
          value={field.key}
          required
          error={Boolean(keyError)}
          helperText={keyError || ' '}
          slotProps={{ htmlInput: { maxLength: LIMITS.key, autoComplete: 'off', spellCheck: false } }}
          sx={{ '& input': { fontFamily: 'ui-monospace, monospace' } }}
          onChange={(event) => onChange({ key: event.target.value.toLowerCase(), keyTouched: true })}
        />
        <SearchSelect
          size="small"
          label="Type"
          options={[{ id: 'text', name: 'Text' }, { id: 'number', name: 'Number' }, { id: 'choice', name: 'Choice' }]}
          value={field.type}
          error={Boolean(typeError)}
          helperText={typeError || ' '}
          onChange={(id) => onChange({ type: id, options: id === 'choice' ? field.options : [], optionWarning: '' })}
          getOptionLabel={(item) => item.name}
          getOptionValue={(item) => item.id}
        />
        <Box sx={{ display: 'flex', alignItems: 'center', minHeight: 40 }}>
          <FormControlLabel
            sx={{ ml: 0 }}
            label="Required"
            control={<Switch size="small" checked={Boolean(field.required)} onChange={(event) => onChange({ required: event.target.checked })} />}
          />
        </Box>
      </Box>
      {field.type === 'choice' ? (
        <Autocomplete
          multiple
          freeSolo
          size="small"
          options={[]}
          value={field.options}
          forcePopupIcon={false}
          getOptionLabel={(option) => optionLabel(option)}
          autoSelect
          open={false}
          onOpen={() => {}}
          onClose={() => {}}
          onChange={(_, value) => setOptions(value)}
          sx={{ mt: 1.25 }}
          renderInput={(params) => (
            <TextField
              {...params}
              label="Options"
              error={Boolean(optionError || field.optionWarning)}
              helperText={optionError || field.optionWarning || ' '}
            />
          )}
        />
      ) : null}
      </Box>
    </Box>
  )
}

function NodeTypesList() {
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const fileRef = useRef(null)
  const [rows, setRows] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [busyDelete, setBusyDelete] = useState(false)
  const [busyCsv, setBusyCsv] = useState(false)
  const [importError, setImportError] = useState('')
  const [replaceCsv, setReplaceCsv] = useState(false)
  const [pendingReplace, setPendingReplace] = useState(false)

  const load = useCallback(async () => {
    try {
      setRows((await get('/node-types')) || EMPTY_LIST)
    } catch (error) {
      setRows(EMPTY_LIST)
      push(error?.message || 'Node types could not be loaded.', 'error')
    }
  }, [push])

  useEffect(() => {
    load()
  }, [load])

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
      ) : (
        <Stack spacing={0.75}>
          {rows.map((row) => (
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
  const idRef = useRef(1)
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
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [iconPath, setIconPath] = useState('')
  const [root, setRoot] = useState(false)
  const [parentCodes, setParentCodes] = useState([])
  const [fields, setFields] = useState([])
  const codeLocked = !isNew && isProtectedCode(code)

  const applyRow = useCallback((row) => {
    const form = formFromProperties(row?.properties)
    setCode(row?.code || '')
    setName(row?.name || '')
    setDescription(row?.description || '')
    setIconPath(row?.iconPath || '')
    setRoot(form.root)
    setParentCodes(form.parentCodes)
    setFields(form.fields)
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
      try {
        if (isNew) {
          await cataloguePromise
          if (live) setReady(true)
          return
        }
        const row = await get(`/node-types/${id}`)
        await cataloguePromise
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

  const draft = useMemo(
    () => ({
      code,
      name,
      description,
      iconPath,
      root,
      parentCodes,
      fields,
      catalogue,
      currentId: isNew ? null : id,
      catalogueReady: catalogueState === 'ready',
    }),
    [code, name, description, iconPath, root, parentCodes, fields, catalogue, currentIdSafe(isNew, id), catalogueState],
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

  const parentOptions = useMemo(() => {
    const options = catalogue
      .filter((type) => isNew || String(type.id) !== String(id))
      .map((type) => ({ code: String(type.code || '').toUpperCase(), name: type.name || type.code, missing: false }))
      .sort((left, right) => left.name.localeCompare(right.name))
    const known = new Set(options.map((option) => option.code))
    parentCodes.forEach((parent) => {
      if (!known.has(parent)) options.push({ code: parent, name: parent, missing: catalogueState === 'ready' })
    })
    return options
  }, [catalogue, parentCodes, id, isNew, catalogueState])
  const parentError = firstError(errors, 'properties.parents')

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
        code: code.trim(),
        name: name.trim(),
        description: description.trim(),
        iconPath: iconPath || null,
        properties: propertiesFromForm({ root, parentCodes, fields }),
      }
      if (isNew) {
        const created = await post('/node-types', body)
        logger.info('node_type.admin_saved', { nodeTypeId: created.id, code: body.code })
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

  const addAttribute = () => {
    if (fields.length >= LIMITS.fields) return
    const localId = `new-${idRef.current++}`
    setFields((current) => [...current, blankAttribute(localId)])
    noteEdit()
    window.requestAnimationFrame(() => {
      document.getElementById(`attribute-label-${localId}`)?.focus()
    })
  }

  const patchAttribute = (localId, patch) => {
    noteEdit()
    setFields((current) => current.map((field) => (field.localId === localId ? { ...field, ...patch } : field)))
  }

  const moveAttribute = (index, delta) => {
    noteEdit()
    setFields((current) => {
      const target = index + delta
      if (target < 0 || target >= current.length) return current
      const next = current.slice()
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return next
    })
  }

  const removeAttribute = (localId) => {
    noteEdit()
    setFields((current) => current.filter((field) => field.localId !== localId))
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
    <Stack ref={formRef} spacing={2} sx={{ maxWidth: 880 }}>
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
      <Section title="Identity" error={Boolean(errors.code || errors.name || errors.description || errors.iconPath)}>
        <Stack spacing={2}>
          <TextField
            label="Code"
            value={code}
            onChange={(event) => {
              noteEdit()
              setCode(event.target.value)
            }}
            fullWidth
            required
            disabled={codeLocked}
            error={Boolean(errors.code)}
            helperText={errors.code || ' '}
            slotProps={{ htmlInput: { maxLength: LIMITS.code, autoComplete: 'off' } }}
          />
          <TextField
            label="Name"
            value={name}
            onChange={(event) => {
              noteEdit()
              setName(event.target.value)
            }}
            fullWidth
            required
            error={Boolean(errors.name)}
            helperText={errors.name || ' '}
            slotProps={{ htmlInput: { maxLength: LIMITS.name } }}
          />
          <TextField
            label="Description"
            value={description}
            onChange={(event) => {
              noteEdit()
              setDescription(event.target.value)
            }}
            fullWidth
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
        </Stack>
      </Section>

      <Section
        title="Where It Can Sit"
        error={Boolean(errors['properties.root'] || parentError)}
      >
        <Stack spacing={1.5}>
            <FormControlLabel
              sx={{ ml: 0 }}
              label="Root type"
              control={<Switch size="small" checked={root} onChange={(event) => { noteEdit(); setRoot(event.target.checked) }} />}
            />
            {errors['properties.root'] ? <FormHelperText error>{errors['properties.root']}</FormHelperText> : null}
            <SearchSelect
              multiple
              size="small"
              label="Allowed Parents"
              loading={catalogueState === 'loading'}
              options={parentOptions}
              value={parentCodes}
              placeholder=""
              error={Boolean(parentError)}
              noOptionsText={catalogueState === 'error' ? 'Node types could not be loaded' : 'No other node types'}
              helperText={parentError || (catalogueState === 'error' ? 'Could not load.' : catalogueState === 'loading' ? 'Loading…' : ' ')}
              getOptionLabel={(option) => (option.missing ? `${option.code} (not found)` : `${option.name} (${option.code})`)}
              getOptionValue={(option) => option.code}
              onChange={(codes) => {
                noteEdit()
                const next = []
                codes.forEach((code) => {
                  const value = String(code || '').toUpperCase()
                  if (value && !next.includes(value)) next.push(value)
                })
                setParentCodes(next)
              }}
            />
          </Stack>
      </Section>

      <Section
        title="Attributes"
        error={Boolean(firstError(errors, 'properties.fields'))}
      >
        {!fields.length ? (
          <Box
            sx={{
              py: 3,
              px: 2,
              textAlign: 'center',
              border: 1,
              borderColor: 'divider',
              borderStyle: 'dashed',
              borderRadius: 2,
            }}
          >
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              No attributes yet
            </Typography>
            <IconAction label="Add Attribute" icon={<AddIcon fontSize="small" />} onClick={addAttribute} />
          </Box>
        ) : (
          <Stack spacing={1.25}>
            {errors['properties.fields'] ? <FormHelperText error>{errors['properties.fields']}</FormHelperText> : null}
            {fields.map((field, index) => (
              <AttributeRow
                key={field.localId}
                field={field}
                index={index}
                count={fields.length}
                errors={errors}
                onChange={(patch) => patchAttribute(field.localId, patch)}
                onMove={moveAttribute}
                onRemove={removeAttribute}
              />
            ))}
            <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <IconAction label="Add Attribute" icon={<AddIcon fontSize="small" />} disabled={fields.length >= LIMITS.fields} onClick={addAttribute} />
              <Typography variant="caption" color="text.secondary">
                {fields.length} of {LIMITS.fields}
              </Typography>
            </Stack>
          </Stack>
        )}
      </Section>

      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        <IconAction
          label={busy ? 'Saving…' : isNew ? 'Create Node Type' : 'Save Node Type'}
          icon={<SaveOutlinedIcon fontSize="small" />}
          disabled={busy || busyDelete}
          onClick={save}
          variant="contained"
        />
        {!isNew && !codeLocked ? (
          <IconAction label="Remove" icon={<DeleteOutlinedIcon fontSize="small" />} color="error" disabled={busy || busyDelete} onClick={askDelete} />
        ) : null}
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

function currentIdSafe(isNew, id) {
  return isNew ? '' : id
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
