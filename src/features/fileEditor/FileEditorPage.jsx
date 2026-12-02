import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  MenuItem,
  Select,
  Stack,
  Tab,
  Tabs,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import SaveAsOutlinedIcon from '@mui/icons-material/SaveAsOutlined';
import UndoOutlinedIcon from '@mui/icons-material/UndoOutlined';
import RedoOutlinedIcon from '@mui/icons-material/RedoOutlined';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import FindReplaceOutlinedIcon from '@mui/icons-material/FindReplaceOutlined';
import AutoFixHighOutlinedIcon from '@mui/icons-material/AutoFixHighOutlined';
import CompressOutlinedIcon from '@mui/icons-material/CompressOutlined';
import FactCheckOutlinedIcon from '@mui/icons-material/FactCheckOutlined';
import WrapTextOutlinedIcon from '@mui/icons-material/WrapTextOutlined';
import FullscreenOutlinedIcon from '@mui/icons-material/FullscreenOutlined';
import FullscreenExitOutlinedIcon from '@mui/icons-material/FullscreenExitOutlined';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined';
import HelpOutlineOutlinedIcon from '@mui/icons-material/HelpOutlineOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';

import { ExerciseLayout } from '../scenario/ExerciseLayout';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { useToastStore } from '../feedback/useToastStore';
import { formatDateTime } from '../../shared/lib/formatDateTime';
import {
  listFiles,
  readFile,
  saveFile,
  saveFileAs,
  validateFile,
} from '../../shared/api/fileEditor';
import { FileExplorer } from './FileExplorer';
import { SaveAsDialog } from './SaveAsDialog';
import {
  formatBytes,
  formatDocument,
  minifyJson,
  supportsFormatting,
} from './formatters';
import {
  isLocalFsSupported,
  listLocalDirectory,
  pickLocalDirectory,
  pickLocalFile,
  readLocalFileHandle,
  resolveLocalFileHandle,
  saveLocalFileAs,
  saveLocalFileHandle,
} from './localFs';

function getLanguageForExtension(ext) {
  switch ((ext || '').toLowerCase()) {
    case 'json':
      return 'json';
    case 'yaml':
    case 'yml':
      return 'yaml';
    case 'xml':
      return 'xml';
    default:
      return 'plaintext';
  }
}

export function FileEditorPage() {
  const theme = useTheme();
  const pushToast = useToastStore((s) => s.push);

  const localSupported = useMemo(() => isLocalFsSupported(), []);

  // Explorer state
  const [sourceMode, setSourceMode] = useState(localSupported ? 'local' : 'server');
  const [localRootHandle, setLocalRootHandle] = useState(null);
  const [currentDir, setCurrentDir] = useState('');
  const [search, setSearch] = useState('');
  const [listing, setListing] = useState(null);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState('');

  // Open tabs state: array of { path, name, extension, language, content, savedContent, version, size, lastModified, encoding, validation: { status, message, line, column } }
  const [tabs, setTabs] = useState([]);
  const [activePath, setActivePath] = useState(null);
  const [saving, setSaving] = useState(false);
  const [openingPath, setOpeningPath] = useState(null);

  // Editor preferences
  const [wordWrap, setWordWrap] = useState('on');
  const [fontSize, setFontSize] = useState(14);
  const [fullscreen, setFullscreen] = useState(false);

  // Dialogs
  const [closeConfirmPath, setCloseConfirmPath] = useState(null);
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [saveAsConflict, setSaveAsConflict] = useState('');
  const [conflictDialog, setConflictDialog] = useState(null); // { path, message }
  const [forceSaveDialog, setForceSaveDialog] = useState(null); // { path, message }

  const editorRef = useRef(null);

  const activeTab = useMemo(
    () => tabs.find((t) => t.path === activePath) || null,
    [tabs, activePath],
  );

  const isDirty = (tab) => tab && tab.content !== tab.savedContent;

  const loadDirectory = useCallback(async (dir = currentDir, q = search, mode = sourceMode, rootHandle = localRootHandle) => {
    setListLoading(true);
    setListError('');
    try {
      if (mode === 'local') {
        const data = await listLocalDirectory(rootHandle, dir, q);
        setListing(data);
      } else {
        const data = await listFiles(dir, q);
        setListing(data);
      }
    } catch (err) {
      setListError(err?.message || 'Failed to load directory');
    } finally {
      setListLoading(false);
    }
  }, [currentDir, search, sourceMode, localRootHandle]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadDirectory(currentDir, search, sourceMode, localRootHandle);
    }, 150);
    return () => clearTimeout(timer);
  }, [currentDir, search, sourceMode, localRootHandle, loadDirectory]);

  const handleSourceModeChange = useCallback((nextMode) => {
    setSourceMode(nextMode);
    setCurrentDir('');
    setSearch('');
  }, []);

  const handlePickLocalFolder = useCallback(async () => {
    try {
      const handle = await pickLocalDirectory();
      setLocalRootHandle(handle);
      setCurrentDir('');
      setSearch('');
    } catch (err) {
      if (err?.name !== 'AbortError') {
        pushToast(err?.message || 'Could not open local folder', 'error');
      }
    }
  }, [pushToast]);

  const openTabFromDoc = useCallback((doc, source, fileHandle = null) => {
    const tabKey = `${source}:${doc.path}`;
    const tabData = {
      path: tabKey,
      displayPath: doc.path,
      source,
      fileHandle,
      name: doc.name,
      extension: doc.extension,
      language: doc.language || getLanguageForExtension(doc.extension),
      content: doc.content ?? '',
      savedContent: doc.content ?? '',
      version: doc.version,
      size: doc.size,
      lastModified: doc.lastModified,
      encoding: doc.encoding || 'UTF-8',
      validation: { status: 'idle', message: '', line: null, column: null },
    };

    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.path === tabKey);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = tabData;
        return next;
      }
      return [...prev, tabData];
    });
    setActivePath(tabKey);
  }, []);

  const handlePickLocalFile = useCallback(async () => {
    try {
      const { handle, doc } = await pickLocalFile();
      openTabFromDoc(doc, 'local', handle);
    } catch (err) {
      if (err?.name !== 'AbortError') {
        pushToast(err?.message || 'Could not open local file', 'error');
      }
    }
  }, [openTabFromDoc, pushToast]);

  // Warn before browser unload if any tab has unsaved changes
  useEffect(() => {
    const hasDirty = tabs.some((t) => t.content !== t.savedContent);
    if (!hasDirty) return undefined;
    const handler = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [tabs]);

  const updateTab = useCallback((path, updater) => {
    setTabs((prev) =>
      prev.map((t) => (t.path === path ? { ...t, ...(typeof updater === 'function' ? updater(t) : updater) } : t)),
    );
  }, []);

  const handleOpenFile = useCallback(async (path, forceReload = false, explicitSource = sourceMode, explicitHandle = null) => {
    const tabKey = `${explicitSource}:${path}`;
    const existing = tabs.find((t) => t.path === tabKey);
    if (existing && !forceReload) {
      setActivePath(tabKey);
      return;
    }

    setOpeningPath(tabKey);
    try {
      if (explicitSource === 'local') {
        const handle = explicitHandle || existing?.fileHandle || (await resolveLocalFileHandle(localRootHandle, path));
        const doc = await readLocalFileHandle(handle, path);
        openTabFromDoc(doc, 'local', handle);
      } else {
        const doc = await readFile(path);
        openTabFromDoc(doc, 'server', null);
      }
    } catch (err) {
      pushToast(err?.message || `Failed to open ${path}`, 'error');
    } finally {
      setOpeningPath(null);
    }
  }, [sourceMode, tabs, localRootHandle, openTabFromDoc, pushToast]);

  const handleValidate = useCallback(async (tab = activeTab) => {
    if (!tab) return null;
    updateTab(tab.path, { validation: { status: 'validating', message: 'Validating...', line: null, column: null } });
    try {
      const res = await validateFile({ format: tab.extension, content: tab.content });
      const validation = {
        status: res.valid ? 'valid' : 'invalid',
        message: res.message || (res.valid ? 'Valid' : 'Invalid'),
        line: res.line ?? null,
        column: res.column ?? null,
      };
      updateTab(tab.path, { validation });
      return res;
    } catch (err) {
      const validation = {
        status: 'invalid',
        message: err?.message || 'Validation failed',
        line: null,
        column: null,
      };
      updateTab(tab.path, { validation });
      return { valid: false, message: validation.message };
    }
  }, [activeTab, updateTab]);

  const performSave = useCallback(async (tab, { forceSave = false, ignoreVersion = false } = {}) => {
    if (!tab) return;
    setSaving(true);
    try {
      // Validate structured formats before saving unless forceSave is explicitly confirmed
      if (!forceSave && tab.extension !== 'txt') {
        const res = await handleValidate(tab);
        if (res && !res.valid) {
          setForceSaveDialog({
            path: tab.path,
            message: res.message || `Invalid ${tab.extension.toUpperCase()} syntax.`,
          });
          return;
        }
      }

      let saved;
      if (tab.source === 'local') {
        saved = await saveLocalFileHandle(tab.fileHandle, tab.content, ignoreVersion ? null : tab.version);
      } else {
        saved = await saveFile({
          path: tab.displayPath,
          content: tab.content,
          expectedVersion: ignoreVersion ? null : tab.version,
          forceSave,
        });
      }

      updateTab(tab.path, {
        savedContent: tab.content,
        version: saved.version,
        size: saved.size,
        lastModified: saved.lastModified,
        validation: forceSave
          ? tab.validation
          : { status: 'valid', message: 'Saved & valid', line: null, column: null },
      });
      pushToast(`Saved ${tab.name}`, 'success');
      loadDirectory(currentDir, search, sourceMode, localRootHandle);
    } catch (err) {
      if (err?.status === 409) {
        setConflictDialog({
          path: tab.path,
          message: err.message || 'This file was modified externally since you opened it.',
        });
      } else {
        pushToast(err?.message || `Failed to save ${tab.name}`, 'error');
      }
    } finally {
      setSaving(false);
    }
  }, [handleValidate, updateTab, pushToast, loadDirectory, currentDir, search]);

  const handleSaveAsTrigger = useCallback(async () => {
    if (!activeTab) return;
    if (activeTab.source === 'local' && typeof window.showSaveFilePicker === 'function') {
      setSaving(true);
      try {
        const { handle, doc } = await saveLocalFileAs(activeTab.content, activeTab.name);
        openTabFromDoc(doc, 'local', handle);
        pushToast(`Saved as ${doc.name}`, 'success');
        loadDirectory(currentDir, search, sourceMode, localRootHandle);
      } catch (err) {
        if (err?.name !== 'AbortError') {
          pushToast(err?.message || 'Save As failed', 'error');
        }
      } finally {
        setSaving(false);
      }
      return;
    }
    setSaveAsConflict('');
    setSaveAsOpen(true);
  }, [activeTab, openTabFromDoc, pushToast, loadDirectory, currentDir, search, sourceMode, localRootHandle]);

  const handleSaveAsSubmit = useCallback(async (targetPath, overwrite) => {
    if (!activeTab) return;
    setSaving(true);
    setSaveAsConflict('');
    try {
      const saved = await saveFileAs({
        path: targetPath,
        content: activeTab.content,
        overwrite,
        forceSave: false,
      });
      setSaveAsOpen(false);
      pushToast(`Saved as ${saved.path}`, 'success');
      await loadDirectory(currentDir, search, sourceMode, localRootHandle);
      await handleOpenFile(saved.path, true, 'server');
    } catch (err) {
      if (err?.status === 409) {
        setSaveAsConflict(err.message || 'A file already exists at that path.');
      } else {
        pushToast(err?.message || 'Save As failed', 'error');
      }
    } finally {
      setSaving(false);
    }
  }, [activeTab, pushToast, loadDirectory, currentDir, search, sourceMode, localRootHandle, handleOpenFile]);

  const handleFormat = useCallback(() => {
    if (!activeTab || !supportsFormatting(activeTab.extension)) return;
    try {
      const formatted = formatDocument(activeTab.extension, activeTab.content);
      updateTab(activeTab.path, {
        content: formatted,
        validation: { status: 'valid', message: 'Formatted', line: null, column: null },
      });
      pushToast('Document formatted', 'success');
    } catch (err) {
      pushToast(err?.message || 'Unable to format document — fix syntax errors first', 'error');
    }
  }, [activeTab, updateTab, pushToast]);

  const handleMinifyJson = useCallback(() => {
    if (!activeTab || activeTab.extension !== 'json') return;
    try {
      const minified = minifyJson(activeTab.content);
      updateTab(activeTab.path, { content: minified });
      pushToast('JSON minified', 'success');
    } catch (err) {
      pushToast(err?.message || 'Invalid JSON — cannot minify', 'error');
    }
  }, [activeTab, updateTab, pushToast]);

  const requestCloseTab = useCallback((path) => {
    const tab = tabs.find((t) => t.path === path);
    if (tab && isDirty(tab)) {
      setCloseConfirmPath(path);
      return;
    }
    setTabs((prev) => {
      const remaining = prev.filter((t) => t.path !== path);
      if (activePath === path) {
        setActivePath(remaining.length > 0 ? remaining[remaining.length - 1].path : null);
      }
      return remaining;
    });
  }, [tabs, activePath]);

  const confirmCloseTab = useCallback(() => {
    const path = closeConfirmPath;
    setCloseConfirmPath(null);
    if (!path) return;
    setTabs((prev) => {
      const remaining = prev.filter((t) => t.path !== path);
      if (activePath === path) {
        setActivePath(remaining.length > 0 ? remaining[remaining.length - 1].path : null);
      }
      return remaining;
    });
  }, [closeConfirmPath, activePath]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      if (!activeTab) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (e.shiftKey) {
          handleSaveAsTrigger();
        } else {
          performSave(activeTab);
        }
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'f') {
        if (supportsFormatting(activeTab.extension)) {
          e.preventDefault();
          handleFormat();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, performSave, handleFormat, handleSaveAsTrigger]);

  const triggerEditorAction = (actionId) => {
    editorRef.current?.trigger('toolbar', actionId, null);
  };

  const renderValidationChip = () => {
    if (!activeTab) return null;
    const v = activeTab.validation || { status: 'idle' };
    if (v.status === 'validating') {
      return <Chip size="small" label="Validating..." color="info" variant="outlined" />;
    }
    if (v.status === 'valid') {
      return (
        <Chip
          size="small"
          icon={<CheckCircleOutlinedIcon />}
          label={`${activeTab.extension.toUpperCase()}: Valid`}
          color="success"
          variant="outlined"
        />
      );
    }
    if (v.status === 'invalid') {
      const loc = v.line ? ` (Line ${v.line}${v.column ? `, Col ${v.column}` : ''})` : '';
      return (
        <Tooltip title={v.message || 'Validation error'}>
          <Chip
            size="small"
            icon={<ErrorOutlineOutlinedIcon />}
            label={`${activeTab.extension.toUpperCase()}: Invalid${loc}`}
            color="error"
            variant="outlined"
          />
        </Tooltip>
      );
    }
    return (
      <Chip
        size="small"
        icon={<HelpOutlineOutlinedIcon />}
        label={`${activeTab.extension.toUpperCase()}: Not validated`}
        variant="outlined"
      />
    );
  };

  const editorBody = (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: fullscreen ? '100vh' : 'calc(100vh - 150px)',
        minHeight: 520,
        border: fullscreen ? 0 : 1,
        borderColor: 'divider',
        borderRadius: fullscreen ? 0 : 1.5,
        overflow: 'hidden',
        bgcolor: 'background.paper',
        ...(fullscreen
          ? { position: 'fixed', inset: 0, zIndex: (t) => t.zIndex.modal + 10 }
          : {}),
      }}
    >
      {/* Toolbar */}
      <Box
        sx={{
          px: 1.5,
          py: 0.75,
          borderBottom: 1,
          borderColor: 'divider',
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 0.75,
          bgcolor: 'background.default',
        }}
      >
        <Button
          size="small"
          variant="contained"
          startIcon={saving ? <CircularProgress size={14} color="inherit" /> : <SaveOutlinedIcon />}
          disabled={!activeTab || saving || !isDirty(activeTab)}
          onClick={() => performSave(activeTab)}
        >
          Save
        </Button>
        <Button
          size="small"
          variant="outlined"
          startIcon={<SaveAsOutlinedIcon />}
          disabled={!activeTab || saving}
          onClick={handleSaveAsTrigger}
        >
          Save As
        </Button>

        <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />

        <Tooltip title="Undo (Ctrl+Z)">
          <span>
            <IconButton size="small" disabled={!activeTab} onClick={() => triggerEditorAction('undo')}>
              <UndoOutlinedIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="Redo (Ctrl+Y)">
          <span>
            <IconButton size="small" disabled={!activeTab} onClick={() => triggerEditorAction('redo')}>
              <RedoOutlinedIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="Find (Ctrl+F)">
          <span>
            <IconButton size="small" disabled={!activeTab} onClick={() => triggerEditorAction('actions.find')}>
              <SearchOutlinedIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="Find & Replace (Ctrl+H)">
          <span>
            <IconButton
              size="small"
              disabled={!activeTab}
              onClick={() => triggerEditorAction('editor.action.startFindReplaceAction')}
            >
              <FindReplaceOutlinedIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>

        {activeTab && supportsFormatting(activeTab.extension) && (
          <>
            <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
            <Tooltip title="Format Document (Ctrl+Shift+F)">
              <Button size="small" startIcon={<AutoFixHighOutlinedIcon />} onClick={handleFormat}>
                Format
              </Button>
            </Tooltip>
            {activeTab.extension === 'json' && (
              <Tooltip title="Minify JSON">
                <Button size="small" startIcon={<CompressOutlinedIcon />} onClick={handleMinifyJson}>
                  Minify
                </Button>
              </Tooltip>
            )}
            <Tooltip title="Validate syntax">
              <Button size="small" startIcon={<FactCheckOutlinedIcon />} onClick={() => handleValidate(activeTab)}>
                Validate
              </Button>
            </Tooltip>
          </>
        )}

        <Box sx={{ flex: 1 }} />

        <Tooltip title="Reload from disk">
          <span>
            <IconButton
              size="small"
              disabled={!activeTab}
              onClick={() => activeTab && handleOpenFile(activeTab.displayPath, true, activeTab.source, activeTab.fileHandle)}
            >
              <RefreshOutlinedIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={wordWrap === 'on' ? 'Disable word wrap' : 'Enable word wrap'}>
          <IconButton
            size="small"
            color={wordWrap === 'on' ? 'primary' : 'default'}
            onClick={() => setWordWrap((w) => (w === 'on' ? 'off' : 'on'))}
          >
            <WrapTextOutlinedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Select
          size="small"
          value={fontSize}
          onChange={(e) => setFontSize(Number(e.target.value))}
          sx={{ height: 28, fontSize: 12, minWidth: 74 }}
        >
          {[12, 13, 14, 16, 18].map((sz) => (
            <MenuItem key={sz} value={sz}>
              {sz}px
            </MenuItem>
          ))}
        </Select>
        <Tooltip title={fullscreen ? 'Exit full screen' : 'Full screen'}>
          <IconButton size="small" onClick={() => setFullscreen((f) => !f)}>
            {fullscreen ? <FullscreenExitOutlinedIcon fontSize="small" /> : <FullscreenOutlinedIcon fontSize="small" />}
          </IconButton>
        </Tooltip>
      </Box>

      {/* Main Split: Explorer + Editor */}
      <Box sx={{ flex: 1, minHeight: 0, display: 'flex' }}>
        {!fullscreen && (
          <Box sx={{ width: 290, minWidth: 230, maxWidth: 420, flexShrink: 0, height: '100%' }}>
            <FileExplorer
              sourceMode={sourceMode}
              onSourceModeChange={handleSourceModeChange}
              localSupported={localSupported}
              localFolderName={localRootHandle?.name || ''}
              onPickLocalFolder={handlePickLocalFolder}
              onPickLocalFile={handlePickLocalFile}
              listing={listing}
              loading={listLoading}
              error={listError}
              activeFilePath={activeTab?.source === sourceMode ? activeTab?.displayPath : null}
              onNavigate={(dir) => setCurrentDir(dir)}
              onOpenFile={(path) => handleOpenFile(path, false, sourceMode)}
              onRefresh={() => loadDirectory(currentDir, search, sourceMode, localRootHandle)}
              search={search}
              onSearchChange={setSearch}
            />
          </Box>
        )}

        {/* Editor Workspace */}
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', height: '100%' }}>
          {/* Tabs */}
          {tabs.length > 0 && (
            <Box sx={{ borderBottom: 1, borderColor: 'divider', bgcolor: 'background.default' }}>
              <Tabs
                value={activePath || false}
                onChange={(_, val) => setActivePath(val)}
                variant="scrollable"
                scrollButtons="auto"
                sx={{ minHeight: 36 }}
              >
                {tabs.map((tab) => {
                  const dirty = isDirty(tab);
                  return (
                    <Tab
                      key={tab.path}
                      value={tab.path}
                      sx={{ minHeight: 36, py: 0.5, px: 1.25, textTransform: 'none' }}
                      label={
                        <Stack direction="row" alignItems="center" spacing={0.75}>
                          <Typography variant="body2" sx={{ fontSize: 12.5 }} fontWeight={dirty ? 700 : 500}>
                            {tab.name}
                            {dirty ? ' *' : ''}
                          </Typography>
                          <Box
                            component="span"
                            role="button"
                            aria-label={`Close ${tab.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              requestCloseTab(tab.path);
                            }}
                            sx={{
                              display: 'inline-flex',
                              p: 0.25,
                              borderRadius: 0.5,
                              '&:hover': { bgcolor: 'action.hover' },
                            }}
                          >
                            <CloseOutlinedIcon sx={{ fontSize: 14 }} />
                          </Box>
                        </Stack>
                      }
                    />
                  );
                })}
              </Tabs>
            </Box>
          )}

          {/* Code Editor or Empty State */}
          <Box sx={{ flex: 1, minHeight: 0, position: 'relative' }}>
            {openingPath && (
              <Box
                sx={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 2,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: 'rgba(0,0,0,0.08)',
                }}
              >
                <CircularProgress size={28} />
              </Box>
            )}

            {activeTab ? (
              <Editor
                key={activeTab.path}
                height="100%"
                language={activeTab.language}
                theme={theme.palette.mode === 'dark' ? 'vs-dark' : 'vs'}
                value={activeTab.content}
                onMount={(editor) => {
                  editorRef.current = editor;
                }}
                onChange={(val) => {
                  updateTab(activeTab.path, {
                    content: val ?? '',
                    validation: { status: 'idle', message: '', line: null, column: null },
                  });
                }}
                options={{
                  fontSize,
                  wordWrap,
                  minimap: { enabled: false },
                  automaticLayout: true,
                  lineNumbers: 'on',
                  bracketPairColorization: { enabled: true },
                  autoIndent: 'full',
                  tabSize: 2,
                  scrollBeyondLastLine: false,
                }}
              />
            ) : (
              <Box
                sx={{
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 1.5,
                  p: 4,
                  textAlign: 'center',
                }}
              >
                <DescriptionOutlinedIcon sx={{ fontSize: 44, color: 'text.disabled' }} />
                <Typography variant="subtitle1" fontWeight={600}>
                  Select a file to start editing
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 380 }}>
                  Browse the workspace on the left and click any supported file (<code>.txt</code>,{' '}
                  <code>.json</code>, <code>.yaml</code>, <code>.yml</code>, <code>.xml</code>) to open it in a tab.
                </Typography>
              </Box>
            )}
          </Box>

          {/* Status Bar */}
          <Box
            sx={{
              px: 1.5,
              py: 0.65,
              borderTop: 1,
              borderColor: 'divider',
              bgcolor: 'background.default',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 1,
            }}
          >
            <Stack direction="row" spacing={1.25} alignItems="center">
              {renderValidationChip()}
              {activeTab?.validation?.status === 'invalid' && activeTab.validation.message && (
                <Typography variant="caption" color="error" noWrap sx={{ maxWidth: 420 }}>
                  {activeTab.validation.message}
                </Typography>
              )}
            </Stack>

            {activeTab && (
              <Stack direction="row" spacing={1.5} alignItems="center">
                <Typography variant="caption" color="text.secondary">
                  {activeTab.source === 'local' ? 'Local' : 'Server'}: {activeTab.displayPath}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {activeTab.encoding}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {formatBytes(activeTab.size)}
                </Typography>
                {activeTab.lastModified && (
                  <Typography variant="caption" color="text.secondary">
                    Modified {formatDateTime(activeTab.lastModified)}
                  </Typography>
                )}
              </Stack>
            )}
          </Box>
        </Box>
      </Box>
    </Box>
  );

  return (
    <ExerciseLayout
      title="File Editor"
      subtitle="Browse, validate, edit, and save workspace configuration and text files (.txt, .json, .yaml, .yml, .xml)."
    >
      {editorBody}

      {/* Unsaved changes confirmation */}
      <ConfirmDialog
        open={Boolean(closeConfirmPath)}
        title="Unsaved changes"
        message="This file has unsaved modifications. Closing the tab will discard your changes."
        confirmLabel="Discard & Close"
        confirmColor="error"
        onClose={() => setCloseConfirmPath(null)}
        onConfirm={confirmCloseTab}
      />

      {/* Save As dialog */}
      <SaveAsDialog
        open={saveAsOpen}
        initialPath={activeTab?.path}
        currentDir={currentDir}
        busy={saving}
        conflictMessage={saveAsConflict}
        onClose={() => {
          setSaveAsOpen(false);
          setSaveAsConflict('');
        }}
        onSubmit={handleSaveAsSubmit}
      />

      {/* Force save invalid structured file */}
      <ConfirmDialog
        open={Boolean(forceSaveDialog)}
        title="Validation failed"
        message={`${forceSaveDialog?.message || 'The file contains syntax errors.'} Do you want to force-save anyway?`}
        confirmLabel="Force Save"
        confirmColor="warning"
        onClose={() => setForceSaveDialog(null)}
        onConfirm={() => {
          const tab = tabs.find((t) => t.path === forceSaveDialog?.path);
          setForceSaveDialog(null);
          if (tab) performSave(tab, { forceSave: true });
        }}
      />

      {/* External modification conflict dialog */}
      <Dialog open={Boolean(conflictDialog)} onClose={() => setConflictDialog(null)} maxWidth="xs" fullWidth>
        <DialogTitle>File changed on disk</DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ mt: 1 }}>
            {conflictDialog?.message}
          </Alert>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setConflictDialog(null)}>Cancel</Button>
          <Button
            variant="outlined"
            onClick={() => {
              const tab = tabs.find((t) => t.path === conflictDialog?.path);
              setConflictDialog(null);
              if (tab) handleOpenFile(tab.displayPath, true, tab.source, tab.fileHandle);
            }}
          >
            Reload from Disk
          </Button>
          <Button
            variant="contained"
            color="warning"
            onClick={() => {
              const tab = tabs.find((t) => t.path === conflictDialog?.path);
              setConflictDialog(null);
              if (tab) performSave(tab, { ignoreVersion: true });
            }}
          >
            Overwrite Disk
          </Button>
        </DialogActions>
      </Dialog>
    </ExerciseLayout>
  );
}
