import { useState } from 'react';
import {
  Box,
  Breadcrumbs,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  InputAdornment,
  Link,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import FolderOpenOutlinedIcon from '@mui/icons-material/FolderOpenOutlined';
import FileOpenOutlinedIcon from '@mui/icons-material/FileOpenOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import DataObjectOutlinedIcon from '@mui/icons-material/DataObjectOutlined';
import CodeOutlinedIcon from '@mui/icons-material/CodeOutlined';
import ArticleOutlinedIcon from '@mui/icons-material/ArticleOutlined';
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import ClearOutlinedIcon from '@mui/icons-material/ClearOutlined';
import { formatDateTime } from '../../shared/lib/formatDateTime';
import { formatBytes } from './formatters';

function getFileVisual(entry) {
  if (entry.type === 'directory') {
    return { icon: <FolderOutlinedIcon fontSize="small" color="primary" />, badge: null };
  }
  if (!entry.supported) {
    return {
      icon: <BlockOutlinedIcon fontSize="small" color="disabled" />,
      badge: { label: entry.extension ? `.${entry.extension}` : 'unsupported', color: 'default' },
    };
  }
  switch ((entry.extension || '').toLowerCase()) {
    case 'json':
      return {
        icon: <DataObjectOutlinedIcon fontSize="small" color="warning" />,
        badge: { label: 'JSON', color: 'warning' },
      };
    case 'yaml':
    case 'yml':
      return {
        icon: <ArticleOutlinedIcon fontSize="small" color="info" />,
        badge: { label: 'YAML', color: 'info' },
      };
    case 'xml':
      return {
        icon: <CodeOutlinedIcon fontSize="small" color="secondary" />,
        badge: { label: 'XML', color: 'secondary' },
      };
    default:
      return {
        icon: <DescriptionOutlinedIcon fontSize="small" color="action" />,
        badge: { label: 'TXT', color: 'default' },
      };
  }
}

export function FileExplorer({
  sourceMode,
  onSourceModeChange,
  localSupported,
  localFolderName,
  onPickLocalFolder,
  onPickLocalFile,
  listing,
  loading,
  error,
  activeFilePath,
  onNavigate,
  onOpenFile,
  onRefresh,
  search,
  onSearchChange,
}) {
  const [hoveredPath, setHoveredPath] = useState(null);
  const breadcrumbs = listing?.breadcrumbs || [{ name: 'Workspace', path: '' }];
  const entries = listing?.entries || [];

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
        borderRight: 1,
        borderColor: 'divider',
        bgcolor: 'background.paper',
      }}
    >
      {/* Header + Refresh */}
      <Box
        sx={{
          px: 1.5,
          py: 1,
          borderBottom: 1,
          borderColor: 'divider',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
        }}
      >
        <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700 }}>
          File Explorer
        </Typography>
        <Tooltip title="Refresh directory">
          <span>
            <IconButton size="small" onClick={onRefresh} disabled={loading}>
              <RefreshOutlinedIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
      </Box>

      {/* Source Switcher: Local Machine vs Server Workspace */}
      <Box sx={{ px: 1.25, py: 0.75, borderBottom: 1, borderColor: 'divider' }}>
        <ToggleButtonGroup
          size="small"
          exclusive
          fullWidth
          value={sourceMode}
          onChange={(_, val) => val && onSourceModeChange(val)}
          sx={{ '& .MuiToggleButton-root': { py: 0.35, fontSize: 11.5, textTransform: 'none' } }}
        >
          <ToggleButton value="local">Local Machine</ToggleButton>
          <ToggleButton value="server">Server Workspace</ToggleButton>
        </ToggleButtonGroup>

        {sourceMode === 'local' && (
          <Stack direction="row" spacing={0.75} sx={{ mt: 0.75 }}>
            <Button
              size="small"
              variant="outlined"
              fullWidth
              startIcon={<FolderOpenOutlinedIcon fontSize="small" />}
              disabled={!localSupported}
              onClick={onPickLocalFolder}
              sx={{ fontSize: 11.5, textTransform: 'none', py: 0.35 }}
            >
              {localFolderName ? 'Change Folder' : 'Open Folder'}
            </Button>
            <Button
              size="small"
              variant="outlined"
              fullWidth
              startIcon={<FileOpenOutlinedIcon fontSize="small" />}
              disabled={!localSupported}
              onClick={onPickLocalFile}
              sx={{ fontSize: 11.5, textTransform: 'none', py: 0.35 }}
            >
              Open File
            </Button>
          </Stack>
        )}

        {sourceMode === 'local' && !localSupported && (
          <Typography variant="caption" color="warning.main" sx={{ display: 'block', mt: 0.5, fontSize: 11 }}>
            Local folder access requires Chrome, Edge, or Brave over localhost/HTTPS.
          </Typography>
        )}
      </Box>

      {/* Search */}
      <Box sx={{ px: 1.25, py: 1, borderBottom: 1, borderColor: 'divider' }}>
        <TextField
          size="small"
          fullWidth
          placeholder="Search files..."
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchOutlinedIcon fontSize="small" color="action" />
                </InputAdornment>
              ),
              endAdornment: search ? (
                <InputAdornment position="end">
                  <IconButton size="small" onClick={() => onSearchChange('')} edge="end">
                    <ClearOutlinedIcon fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : null,
            },
          }}
        />
      </Box>

      {/* Breadcrumbs */}
      <Box
        sx={{
          px: 1.5,
          py: 0.75,
          borderBottom: 1,
          borderColor: 'divider',
          bgcolor: 'action.hover',
          overflowX: 'auto',
        }}
      >
        <Breadcrumbs maxItems={4} sx={{ fontSize: 12 }}>
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return isLast ? (
              <Typography key={crumb.path || 'root'} variant="caption" color="text.primary" sx={{ fontWeight: 700 }}>
                {crumb.name}
              </Typography>
            ) : (
              <Link
                key={crumb.path || 'root'}
                component="button"
                variant="caption"
                underline="hover"
                color="inherit"
                onClick={() => onNavigate(crumb.path)}
              >
                {crumb.name}
              </Link>
            );
          })}
        </Breadcrumbs>
      </Box>

      {/* Entries */}
      <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {loading && (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
            <CircularProgress size={22} />
          </Box>
        )}

        {!loading && error && (
          <Box sx={{ p: 2 }}>
            <Typography variant="caption" color="error">
              {error}
            </Typography>
          </Box>
        )}

        {!loading && !error && entries.length === 0 && (
          <Box sx={{ p: 2.5, textAlign: 'center' }}>
            <Typography variant="caption" color="text.secondary">
              {search ? 'No matching files in this directory.' : 'This directory is empty.'}
            </Typography>
          </Box>
        )}

        {!loading && !error && entries.length > 0 && (
          <List dense disablePadding>
            {entries.map((entry) => {
              const isDir = entry.type === 'directory';
              const isSelected = !isDir && entry.path === activeFilePath;
              const disabled = !isDir && !entry.supported;
              const visual = getFileVisual(entry);

              const secondary = isDir
                ? entry.lastModified
                  ? formatDateTime(entry.lastModified)
                  : 'Folder'
                : `${formatBytes(entry.size)}${entry.lastModified ? ` · ${formatDateTime(entry.lastModified)}` : ''}`;

              return (
                <Tooltip
                  key={entry.path}
                  title={disabled ? 'Unsupported file type — only .txt, .json, .yaml, .yml, .xml can be opened' : ''}
                  placement="right"
                  disableHoverListener={!disabled}
                >
                  <span>
                    <ListItemButton
                      selected={isSelected}
                      disabled={disabled}
                      onMouseEnter={() => setHoveredPath(entry.path)}
                      onMouseLeave={() => setHoveredPath(null)}
                      onClick={() => {
                        if (isDir) onNavigate(entry.path);
                        else if (entry.supported) onOpenFile(entry.path);
                      }}
                      sx={{
                        py: 0.65,
                        px: 1.25,
                        opacity: disabled ? 0.55 : 1,
                        bgcolor: hoveredPath === entry.path && !isSelected ? 'action.hover' : undefined,
                      }}
                    >
                      <ListItemIcon sx={{ minWidth: 30 }}>{visual.icon}</ListItemIcon>
                      <ListItemText
                        primary={
                          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 0.75 }}>
                            <Typography variant="body2" noWrap sx={{ fontSize: 13, fontWeight: isSelected ? 700 : 500 }}>
                              {entry.name}
                            </Typography>
                            {visual.badge && (
                              <Chip
                                label={visual.badge.label}
                                size="small"
                                color={visual.badge.color}
                                variant="outlined"
                                sx={{ height: 18, fontSize: 10, '& .MuiChip-label': { px: 0.6 } }}
                              />
                            )}
                          </Box>
                        }
                        secondary={
                          <Typography variant="caption" color="text.secondary" noWrap sx={{ fontSize: 11 }}>
                            {secondary}
                          </Typography>
                        }
                      />
                    </ListItemButton>
                  </span>
                </Tooltip>
              );
            })}
          </List>
        )}
      </Box>
    </Box>
  );
}
