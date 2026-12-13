import { useCallback, useEffect, useRef, useState } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import { del, get, httpBlob, postForm } from '../../shared/api/http'
import { IconAction } from '../../shared/ui/IconAction'

export const EXERCISE_FILE_ACCEPT = '.txt,.doc,.docx,.pdf,.jpg,.jpeg,.png,.gif,.webp'
const ACCEPT_LABEL = 'TXT, DOC, DOCX, PDF, JPG, JPEG, PNG, GIF, WEBP'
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
    </Box>
  )
}

/**
 * Multi-file attachments for scenario, RM directive, national aim, and COSC instructions.
 * @param {string} filesBasePath API prefix without `/files`, e.g. `/scenarios/12`
 */
export function ExerciseFileAttachments({
  filesBasePath,
  canWrite = false,
  disabled = false,
  title = 'Attachments',
}) {
  const inputRef = useRef(null)
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [expandedId, setExpandedId] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [textPreview, setTextPreview] = useState('')

  const load = useCallback(async () => {
    if (!filesBasePath) {
      setRows([])
      return
    }
    const list = (await get(`${filesBasePath}/files`)) || []
    setRows(Array.isArray(list) ? list : [])
  }, [filesBasePath])

  useEffect(() => {
    let live = true
    setError('')
    load()
      .catch((failure) => {
        if (live) setError(failure?.message || 'Files could not be loaded.')
      })
    return () => {
      live = false
    }
  }, [load])

  useEffect(() => {
    let live = true
    let objectUrl = null
    setPreviewUrl(null)
    setTextPreview('')
    if (!expandedId || !filesBasePath) return undefined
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
      } catch {
        if (live) setError('Preview could not be loaded.')
      }
    })()
    return () => {
      live = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [expandedId, filesBasePath, rows])

  const upload = async (file) => {
    if (!file || !filesBasePath) return
    if (file.size > MAX_BYTES) {
      setError(`The file is larger than ${MAX_LABEL}.`)
      return
    }
    setBusy(true)
    setError('')
    try {
      const formData = new FormData()
      formData.append('file', file)
      await postForm(`${filesBasePath}/files`, formData)
      await load()
    } catch (failure) {
      setError(failure?.message || 'Upload failed.')
    } finally {
      setBusy(false)
    }
  }

  const onPick = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) upload(file)
  }

  const remove = async (file) => {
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
      setError(failure?.message || 'Download failed.')
    }
  }

  const write = canWrite && !disabled

  return (
    <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper', p: 2 }}>
      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
        {title}
      </Typography>
      {write ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
          Allowed types: {ACCEPT_LABEL}. Max size: {MAX_LABEL}.
        </Typography>
      ) : (
        <Box sx={{ mb: 1.5 }} />
      )}
      <input ref={inputRef} type="file" accept={EXERCISE_FILE_ACCEPT} hidden onChange={onPick} />
      {write ? (
        <Box sx={{ mb: 1.5 }}>
          <IconAction
            label="Add file"
            icon={<UploadFileOutlinedIcon fontSize="small" />}
            onClick={() => inputRef.current?.click()}
            disabled={busy || !filesBasePath}
          />
        </Box>
      ) : null}
      {!rows.length ? (
        <Typography variant="body2" color="text.secondary">
          No files attached.
        </Typography>
      ) : (
        <Stack spacing={1}>
          {rows.map((file) => {
            const key = fileSegment(file)
            const open = expandedId === key
            return (
              <Box key={key} sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1.25 }}>
                <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                  <Typography variant="body2" sx={{ fontWeight: 600, flex: 1, minWidth: 0 }} noWrap>
                    {file.displayName}
                  </Typography>
                  <IconAction
                    label={open ? 'Hide' : 'View'}
                    onClick={() => setExpandedId(open ? null : key)}
                    disabled={busy}
                  />
                  <IconAction
                    label="Download"
                    icon={<DownloadOutlinedIcon fontSize="small" />}
                    onClick={() => download(file)}
                    disabled={busy}
                  />
                  {write ? (
                    <IconAction
                      label="Remove"
                      icon={<DeleteOutlinedIcon fontSize="small" />}
                      color="error"
                      onClick={() => remove(file)}
                      disabled={busy}
                    />
                  ) : null}
                </Stack>
                {open ? (
                  <FilePreview
                    fileName={file.displayName}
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