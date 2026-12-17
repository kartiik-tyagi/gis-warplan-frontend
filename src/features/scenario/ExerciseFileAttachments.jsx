import { useCallback, useEffect, useRef, useState } from 'react'
import { Box, Button, Stack, Typography } from '@mui/material'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import { del, get, httpBlob, postForm } from '../../shared/api/http'
import { sortAlpha } from '../../shared/lib/alphaSort'
import { IconAction } from '../../shared/ui/IconAction'

export const EXERCISE_FILE_ACCEPT = '.txt,.doc,.docx,.pdf,.jpg,.jpeg,.png,.gif,.webp'
const MAX_BYTES = 50 * 1024 * 1024
const MAX_LABEL = '50 MB'

function extensionOf(name) {
  const parts = String(name || '').toLowerCase().split('.')
  return parts.length > 1 ? parts.at(-1) : ''
}

function kindOf(name) {
  const ext = extensionOf(name)
  if (ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'gif' || ext === 'webp') return 'image'
  if (ext === 'pdf') return 'pdf'
  if (ext === 'txt') return 'text'
  return 'other'
}

function fileSegment(file) {
  return file?.id == null ? 'legacy' : String(file.id)
}

function canPreviewKind(name) {
  const kind = kindOf(name)
  return kind === 'image' || kind === 'pdf' || kind === 'text'
}

function FilePreview({ fileName, previewUrl, textPreview }) {
  const kind = kindOf(fileName)
  if (!fileName) return null
  return (
    <Box sx={{ mt: 1 }}>
      {kind === 'image' && previewUrl ? (
        <Box
          component="img"
          src={previewUrl}
          alt={fileName}
          sx={{ display: 'block', maxWidth: '100%', maxHeight: 280, borderRadius: 1, border: 1, borderColor: 'divider' }}
        />
      ) : null}
      {kind === 'pdf' && previewUrl ? (
        <Box
          component="iframe"
          title={fileName}
          src={previewUrl}
          sx={{ width: '100%', height: 360, border: 1, borderColor: 'divider', borderRadius: 1 }}
        />
      ) : null}
      {kind === 'text' && textPreview ? (
        <Box
          component="pre"
          sx={{
            m: 0,
            p: 1.5,
            maxHeight: 240,
            overflow: 'auto',
            border: 1,
            borderColor: 'divider',
            borderRadius: 1,
            bgcolor: 'action.hover',
            fontSize: '0.85rem',
            whiteSpace: 'pre-wrap',
          }}
        >
          {textPreview}
        </Box>
      ) : null}
      {kind === 'other' ? (
        <Typography variant="body2" color="text.secondary">
          Preview is not available for this file type. Use Download to open it.
        </Typography>
      ) : null}
    </Box>
  )
}

export async function uploadExerciseFiles(filesBasePath, files) {
  const list = Array.isArray(files) ? files.filter(Boolean) : files ? [files] : []
  for (const file of list) {
    const formData = new FormData()
    formData.append('file', file)
    await postForm(`${filesBasePath}/files`, formData)
  }
}

/**
 * Multi-file attachments for scenario, RM directive, national aim, and COSC instructions.
 * Pass filesBasePath to upload immediately, or pendingFiles + onPendingFilesChange before the owner exists.
 */
export function ExerciseFileAttachments({
  filesBasePath,
  pendingFiles,
  onPendingFilesChange,
  canWrite = false,
  disabled = false,
  title = 'Attachments',
}) {
  const inputRef = useRef(null)
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [missingKeys, setMissingKeys] = useState(() => new Set())
  const [expandedId, setExpandedId] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [textPreview, setTextPreview] = useState('')
  const pending = Array.isArray(pendingFiles) ? pendingFiles : []
  const pendingMode = typeof onPendingFilesChange === 'function'

  const load = useCallback(async () => {
    if (!filesBasePath) {
      setRows([])
      return
    }
    const list = (await get(`${filesBasePath}/files`)) || []
    setRows(Array.isArray(list) ? list : [])
    setMissingKeys(new Set())
  }, [filesBasePath])

  useEffect(() => {
    let live = true
    setError('')
    if (pendingMode) return undefined
    load().catch((failure) => {
      if (live) setError(failure?.message || 'Files could not be loaded.')
    })
    return () => {
      live = false
    }
  }, [load, pendingMode])

  useEffect(() => {
    let live = true
    let objectUrl = null
    setPreviewUrl(null)
    setTextPreview('')
    if (!expandedId) return undefined

    // Pending (not yet saved) files — preview from the local File object only when opened.
    if (pendingMode && expandedId.startsWith('pending-')) {
      const index = Number(expandedId.slice('pending-'.length))
      const file = pending[index]
      if (!file) return undefined
      const kind = kindOf(file.name)
      ;(async () => {
        try {
          if (kind === 'text') {
            const text = await file.text()
            if (live) setTextPreview(text)
            return
          }
          if (kind === 'image' || kind === 'pdf') {
            objectUrl = URL.createObjectURL(file)
            if (live) setPreviewUrl(objectUrl)
          }
        } catch {
          if (live) setError('Preview could not be loaded.')
        }
      })()
      return () => {
        live = false
        if (objectUrl) URL.revokeObjectURL(objectUrl)
      }
    }

    if (!filesBasePath || pendingMode) return undefined
    const row = rows.find((file) => fileSegment(file) === expandedId)
    if (!row?.displayName) return undefined
    const kind = kindOf(row.displayName)
    ;(async () => {
      try {
        const blob = await httpBlob(`${filesBasePath}/files/${expandedId}`)
        if (!live) return
        if (kind === 'text') {
          setTextPreview(await blob.text())
          return
        }
        if (kind === 'image' || kind === 'pdf') {
          objectUrl = URL.createObjectURL(blob)
          setPreviewUrl(objectUrl)
        }
      } catch (failure) {
        if (live) {
          setMissingKeys((current) => new Set(current).add(expandedId))
          if (!(failure?.status === 404 || /not found/i.test(failure?.message || ''))) {
            setError(failure?.message || 'File not found.')
          }
        }
      }
    })()
    return () => {
      live = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [expandedId, filesBasePath, pendingMode, pending, rows])

  const uploadMany = async (files) => {
    const chosen = Array.from(files || []).filter(Boolean)
    if (!chosen.length) return
    const oversized = chosen.find((file) => file.size > MAX_BYTES)
    if (oversized) {
      setError(`“${oversized.name}” is larger than ${MAX_LABEL}.`)
      return
    }
    // Keep preview closed after upload — user must opt in with Preview.
    setExpandedId(null)
    if (pendingMode) {
      setError('')
      onPendingFilesChange([...pending, ...chosen])
      return
    }
    if (!filesBasePath) return
    setBusy(true)
    setError('')
    try {
      await uploadExerciseFiles(filesBasePath, chosen)
      await load()
    } catch (failure) {
      setError(failure?.message || 'Upload failed.')
    } finally {
      setBusy(false)
    }
  }

  const onPick = (event) => {
    const chosen = Array.from(event.target.files || [])
    event.target.value = ''
    uploadMany(chosen)
  }

  const removeStored = async (file) => {
    if (!filesBasePath || !file) return
    setBusy(true)
    setError('')
    try {
      await del(`${filesBasePath}/files/${fileSegment(file)}`)
      if (expandedId === fileSegment(file)) setExpandedId(null)
      await load()
    } catch (failure) {
      setError(failure?.message || 'The file could not be removed.')
    } finally {
      setBusy(false)
    }
  }

  const removePending = (index) => {
    if (expandedId === `pending-${index}`) setExpandedId(null)
    onPendingFilesChange(pending.filter((_, i) => i !== index))
  }

  const download = async (file) => {
    if (!filesBasePath || !file) return
    try {
      const blob = await httpBlob(`${filesBasePath}/files/${fileSegment(file)}`)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = file.displayName || 'attachment'
      link.click()
      URL.revokeObjectURL(url)
    } catch (failure) {
      setMissingKeys((current) => new Set(current).add(fileSegment(file)))
      if (!(failure?.status === 404 || /not found/i.test(failure?.message || ''))) {
        setError(failure?.message || 'File not found.')
      }
    }
  }

  const write = canWrite && !disabled
  const shown = sortAlpha(pendingMode
    ? pending.map((file, index) => ({
      key: `pending-${index}`,
      name: file.name,
      pendingIndex: index,
      previewable: canPreviewKind(file.name),
    }))
    : rows.map((file) => ({
      key: fileSegment(file),
      name: file.displayName,
      stored: file,
      previewable: canPreviewKind(file.displayName),
    })), (item) => item.name)

  return (
    <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper', p: 2 }}>
      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
        {title}
      </Typography>
      <Box sx={{ mb: 1.5 }} />
      <input
        ref={inputRef}
        type="file"
        accept={EXERCISE_FILE_ACCEPT}
        multiple
        hidden
        onChange={onPick}
      />
      {write ? (
        <Button
          type="button"
          size="small"
          variant="outlined"
          startIcon={<UploadFileOutlinedIcon fontSize="small" />}
          onClick={() => inputRef.current?.click()}
          disabled={busy || (!pendingMode && !filesBasePath)}
          sx={{ mb: 1.5, textTransform: 'none' }}
        >
          Add files
        </Button>
      ) : null}
      {!shown.length ? (
        <Typography variant="body2" color="text.secondary">
          No files attached.
        </Typography>
      ) : (
        <Stack spacing={1}>
          {shown.map((item) => {
            const open = expandedId === item.key
            const missing = missingKeys.has(item.key)
            return (
              <Box key={item.key} sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1.25 }}>
                <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                  <Typography variant="body2" sx={{ fontWeight: 600, flex: 1, minWidth: 0 }} noWrap>
                    {item.name}
                    {pendingMode ? ' (uploads after save)' : ''}
                  </Typography>
                  {item.previewable ? (
                    <IconAction
                      label={open ? 'Hide preview' : 'Preview'}
                      icon={open ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />}
                      onClick={() => setExpandedId(open ? null : item.key)}
                      disabled={busy || missing}
                    />
                  ) : null}
                  {!pendingMode ? (
                    <IconAction
                      label="Download"
                      icon={<DownloadOutlinedIcon fontSize="small" />}
                      onClick={() => download(item.stored)}
                      disabled={busy || missing}
                    />
                  ) : null}
                  {write ? (
                    <IconAction
                      label="Remove"
                      icon={<DeleteOutlinedIcon fontSize="small" />}
                      color="error"
                      onClick={() => (pendingMode ? removePending(item.pendingIndex) : removeStored(item.stored))}
                      disabled={busy}
                    />
                  ) : null}
                </Stack>
                {missing ? (
                  <Typography variant="body2" color="error" sx={{ mt: 1 }}>
                    File not found.
                  </Typography>
                ) : null}
                {open && !missing ? (
                  <FilePreview
                    fileName={item.name}
                    previewUrl={previewUrl}
                    textPreview={textPreview}
                  />
                ) : null}
              </Box>
            )
          })}
        </Stack>
      )}
      {error ? (
        <Typography variant="body2" color="error" sx={{ mt: 1.5 }}>
          {error}
        </Typography>
      ) : null}
    </Box>
  )
}
