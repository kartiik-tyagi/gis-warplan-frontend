import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';

const SUPPORTED_EXTENSIONS = ['txt', 'json', 'yaml', 'yml', 'xml'];

function splitPath(fullPath = '') {
  const normalized = fullPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const lastSlash = normalized.lastIndexOf('/');
  const dir = lastSlash >= 0 ? normalized.slice(0, lastSlash) : '';
  const file = lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized;
  const dot = file.lastIndexOf('.');
  if (dot > 0) {
    const ext = file.slice(dot + 1).toLowerCase();
    return {
      dir,
      baseName: file.slice(0, dot),
      ext: SUPPORTED_EXTENSIONS.includes(ext) ? ext : 'txt',
    };
  }
  return { dir, baseName: file || 'untitled', ext: 'txt' };
}

export function SaveAsDialog({ open, initialPath, currentDir, busy, conflictMessage, onClose, onSubmit }) {
  const [directory, setDirectory] = useState('');
  const [baseName, setBaseName] = useState('untitled');
  const [extension, setExtension] = useState('txt');

  useEffect(() => {
    if (!open) return;
    if (initialPath) {
      const parts = splitPath(initialPath);
      setDirectory(parts.dir);
      setBaseName(parts.baseName);
      setExtension(parts.ext);
    } else {
      setDirectory(currentDir || '');
      setBaseName('untitled');
      setExtension('txt');
    }
  }, [open, initialPath, currentDir]);

  const cleanDir = directory.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const cleanName = baseName.trim().replace(/[/\\]/g, '');
  const targetPath = cleanName ? `${cleanDir ? `${cleanDir}/` : ''}${cleanName}.${extension}` : '';

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Save As</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label="Directory (relative to workspace)"
            size="small"
            fullWidth
            value={directory}
            onChange={(e) => setDirectory(e.target.value)}
            placeholder="e.g. configs/scenarios (leave empty for root)"
            disabled={busy}
          />
          <Stack direction="row" spacing={1.25}>
            <TextField
              label="File Name"
              size="small"
              fullWidth
              value={baseName}
              onChange={(e) => setBaseName(e.target.value)}
              disabled={busy}
              autoFocus
            />
            <TextField
              label="Format"
              select
              size="small"
              value={extension}
              onChange={(e) => setExtension(e.target.value)}
              disabled={busy}
              sx={{ minWidth: 110 }}
            >
              {SUPPORTED_EXTENSIONS.map((ext) => (
                <MenuItem key={ext} value={ext}>
                  .{ext}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          <Typography variant="caption" color="text.secondary">
            Destination: <strong>{targetPath || '—'}</strong>
          </Typography>
          {conflictMessage && (
            <Alert severity="warning">
              {conflictMessage} Click <strong>Overwrite</strong> to replace the existing file.
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        {conflictMessage ? (
          <Button
            variant="contained"
            color="warning"
            disabled={!targetPath || busy}
            onClick={() => onSubmit(targetPath, true)}
          >
            Overwrite
          </Button>
        ) : (
          <Button
            variant="contained"
            disabled={!targetPath || busy}
            onClick={() => onSubmit(targetPath, false)}
          >
            Save
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
