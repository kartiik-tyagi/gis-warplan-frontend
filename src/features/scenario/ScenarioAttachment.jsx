import { useEffect, useRef, useState } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined'
import { uploadScenarioAttachment } from '../../shared/api/assets'
import { del, httpBlob } from '../../shared/api/http'
import { IconAction } from '../../shared/ui/IconAction'

const ACCEPT = '.txt,.doc,.docx,.pdf,.jpg,.jpeg,.png,.gif,.webp'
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
  if (ext === 'doc' || ext === 'docx') return 'document'
  return 'other'
}

export async function uploadAttachment(scenarioId, file) {
  return uploadScenarioAttachment(scenarioId, file)
}

function AttachmentPreview({ fileName, previewUrl, textPreview }) {
  const kind = kindOf(fileName)
  if (!fileName) return null

  return (
    <Box sx={{ mt: 1 }}>
      <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
        {fileName}
      </Typography>
      {kind === 'image' && previewUrl ? (
        <Box
          component="img"
          src={previewUrl}
          alt={fileName}
          sx={{
            display: 'block',
            maxWidth: '100%',
            maxHeight: 360,
            borderRadius: 1,
            border: 1,
            borderColor: 'divider',
          }}
        />
      ) : null}
      {kind === 'pdf' && previewUrl ? (
        <Box
          component="iframe"
          title={fileName}
          src={previewUrl}
          sx={{
            width: '100%',
            height: 420,
            border: 1,
            borderColor: 'divider',
            borderRadius: 1,
          }}
        />
      ) : null}
      {kind === 'text' && textPreview ? (
        <Box
          component="pre"
          sx={{
            m: 0,
            p: 1.5,
            maxHeight: 320,
            overflow: 'auto',
            border: 1,
            borderColor: 'divider',
            borderRadius: 1,
            bgcolor: 'action.hover',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
            fontSize: '0.85rem',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        >
          {textPreview}
        </Box>
      ) : null}
      {kind === 'document' || kind === 'other' ? (
        <Typography variant="body2" color="text.secondary">
          Preview is not available for this file type. Use Download to open it.
        </Typography>
      ) : null}
    </Box>
  )
}

/** Upload + view/download for a scenario attachment (txt, doc, pdf, jpg). */
export function ScenarioAttachment({
  scenarioId,
  fileName,
  pendingFile = null,
  onPendingChange,
  onChanged,
  disabled = false,
}) {
  const inputRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [missing, setMissing] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [textPreview, setTextPreview] = useState('')
  const isCreate = !scenarioId
  const displayName = pendingFile?.name || fileName || ''
  const kind = kindOf(displayName)

  // Never auto-preview — load content only when the user opens preview.
  useEffect(() => {
    let live = true
    let objectUrl = null
    setPreviewUrl(null)
    setTextPreview('')
    setError('')
    setMissing(false)

    if (!previewOpen || !displayName) return undefined

    if (pendingFile) {
      const pendingKind = kindOf(pendingFile.name)
      ;(async () => {
        try {
          if (pendingKind === 'text') {
            const text = await pendingFile.text()
            if (live) setTextPreview(text)
            return
          }
          if (pendingKind === 'image' || pendingKind === 'pdf') {
            objectUrl = URL.createObjectURL(pendingFile)
            if (live) setPreviewUrl(objectUrl)
          }
        } catch {
          if (live) setError('The selected file could not be previewed.')
        }
      })()
      return () => {
        live = false
        if (objectUrl) URL.revokeObjectURL(objectUrl)
      }
    }

    if (!scenarioId || !fileName) return undefined

    ;(async () => {
      try {
        const blob = await httpBlob(`/scenarios/${scenarioId}/attachment`)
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
          setMissing(true)
          setError(failure?.status === 404 || /not found/i.test(failure?.message || '') ? 'File not found.' : (failure?.message || 'File not found.'))
        }
      }
    })()

    return () => {
      live = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [scenarioId, fileName, kind, pendingFile, previewOpen, displayName])

  // New/replaced file → hide preview until the user asks again.
  useEffect(() => {
    setPreviewOpen(false)
    setMissing(false)
  }, [scenarioId, fileName, pendingFile])

  const pick = () => inputRef.current?.click()

  const onFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (file.size > MAX_BYTES) {
      setError(`The file is larger than ${MAX_LABEL}.`)
      return
    }

    if (isCreate) {
      setError('')
      setPreviewOpen(false)
      onPendingChange?.(file)
      return
    }

    setBusy(true)
    setError('')
    setPreviewOpen(false)
    try {
      const result = await uploadAttachment(scenarioId, file)
      onChanged?.(result.attachedFile || file.name)
    } catch (failure) {
      setError(failure?.message || 'Upload failed.')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (isCreate) {
      onPendingChange?.(null)
      setPreviewOpen(false)
      setError('')
      return
    }
    if (!scenarioId) return
    setBusy(true)
    setError('')
    try {
      await del(`/scenarios/${scenarioId}/attachment`)
      setPreviewOpen(false)
      onChanged?.(null)
    } catch (failure) {
      setError(failure?.message || 'The attachment could not be removed.')
    } finally {
      setBusy(false)
    }
  }

  const download = async () => {
    if (pendingFile) {
      const url = URL.createObjectURL(pendingFile)
      const link = document.createElement('a')
      link.href = url
      link.download = pendingFile.name
      link.click()
      URL.revokeObjectURL(url)
      return
    }
    try {
      const blob = await httpBlob(`/scenarios/${scenarioId}/attachment`)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = fileName || 'attachment'
      link.click()
      URL.revokeObjectURL(url)
    } catch (failure) {
      setMissing(true)
      setError(failure?.status === 404 || /not found/i.test(failure?.message || '') ? 'File not found.' : (failure?.message || 'File not found.'))
    }
  }

  const hasFile = Boolean(displayName)
  const chooseLabel = hasFile ? (isCreate ? 'Change file' : 'Replace file') : (isCreate ? 'Choose file' : 'Upload file')
  const canPreview = hasFile && (kind === 'image' || kind === 'pdf' || kind === 'text')

  return (
    <Box
      sx={{
        border: 1,
        borderColor: 'divider',
        borderRadius: 2,
        bgcolor: 'background.paper',
        p: 2,
      }}
    >
      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
        Attachment
      </Typography>
      <Box sx={{ mb: 1.5 }} />

      <input ref={inputRef} type="file" accept={ACCEPT} hidden onChange={onFile} />

      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', mb: hasFile && previewOpen ? 2 : 0 }}>
        {!disabled ? (
          <IconAction
            label={chooseLabel}
            icon={<UploadFileOutlinedIcon fontSize="small" />}
            onClick={pick}
            disabled={busy}
          />
        ) : null}
        {hasFile ? (
          <>
            {canPreview ? (
              <IconAction
                label={previewOpen ? 'Hide preview' : 'Preview'}
                icon={previewOpen ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />}
                onClick={() => setPreviewOpen((open) => !open)}
                disabled={busy || missing}
              />
            ) : null}
            <IconAction label="Download" icon={<DownloadOutlinedIcon fontSize="small" />} onClick={download} disabled={busy || missing} />
            {!disabled ? (
              <IconAction label="Remove" icon={<DeleteOutlinedIcon fontSize="small" />} color="error" onClick={remove} disabled={busy} />
            ) : null}
          </>
        ) : null}
      </Stack>

      {disabled && !hasFile ? (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          No attachment on this scenario.
        </Typography>
      ) : null}

      {hasFile && !previewOpen ? (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {displayName}
        </Typography>
      ) : null}

      {previewOpen ? (
        <AttachmentPreview fileName={displayName} previewUrl={previewUrl} textPreview={textPreview} />
      ) : null}

      {error ? (
        <Typography variant="body2" color="error" sx={{ mt: 1.5 }}>
          {error}
        </Typography>
      ) : null}
    </Box>
  )
}
