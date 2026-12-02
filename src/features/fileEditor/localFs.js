const SUPPORTED_EXTENSIONS = new Set(['txt', 'json', 'yaml', 'yml', 'xml']);
const MAX_LOCAL_FILE_BYTES = 5 * 1024 * 1024; // 5 MiB

export function isLocalFsSupported() {
  return (
    typeof window !== 'undefined' &&
    typeof window.showDirectoryPicker === 'function' &&
    typeof window.showOpenFilePicker === 'function'
  );
}

export function getExtension(filename = '') {
  const dot = filename.lastIndexOf('.');
  return dot > 0 ? filename.slice(dot + 1).toLowerCase() : '';
}

export function getLanguage(ext) {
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

async function sha256Hex(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function pickLocalDirectory() {
  return window.showDirectoryPicker({ mode: 'readwrite' });
}

export async function pickLocalFile() {
  const [handle] = await window.showOpenFilePicker({
    multiple: false,
    types: [
      {
        description: 'Supported Text & Config Files',
        accept: {
          'text/plain': ['.txt'],
          'application/json': ['.json'],
          'application/x-yaml': ['.yaml', '.yml'],
          'application/xml': ['.xml'],
        },
      },
    ],
  });
  const doc = await readLocalFileHandle(handle, handle.name);
  return { handle, doc };
}

async function resolveDirectoryHandle(rootHandle, relativePath = '') {
  let dir = rootHandle;
  const segments = relativePath.split('/').filter(Boolean);
  for (const seg of segments) {
    dir = await dir.getDirectoryHandle(seg);
  }
  return dir;
}

export async function listLocalDirectory(rootHandle, relativePath = '', search = '') {
  if (!rootHandle) {
    return { path: '', breadcrumbs: [{ name: 'Local Machine', path: '' }], entries: [] };
  }
  const dirHandle = await resolveDirectoryHandle(rootHandle, relativePath);
  const query = (search || '').trim().toLowerCase();
  const entries = [];

  for await (const [name, handle] of dirHandle.entries()) {
    if (name.startsWith('.')) continue;
    if (query && !name.toLowerCase().includes(query)) continue;

    const entryPath = relativePath ? `${relativePath}/${name}` : name;
    if (handle.kind === 'directory') {
      entries.push({
        name,
        path: entryPath,
        type: 'directory',
        extension: null,
        supported: false,
        size: null,
        lastModified: null,
      });
    } else {
      const ext = getExtension(name);
      const file = await handle.getFile();
      entries.push({
        name,
        path: entryPath,
        type: 'file',
        extension: ext,
        supported: SUPPORTED_EXTENSIONS.has(ext),
        size: file.size,
        lastModified: new Date(file.lastModified).toISOString(),
      });
    }
  }

  entries.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });

  const breadcrumbs = [{ name: rootHandle.name || 'Local Folder', path: '' }];
  let acc = '';
  for (const seg of relativePath.split('/').filter(Boolean)) {
    acc = acc ? `${acc}/${seg}` : seg;
    breadcrumbs.push({ name: seg, path: acc });
  }

  return { path: relativePath, breadcrumbs, entries };
}

export async function resolveLocalFileHandle(rootHandle, relativePath) {
  const segments = relativePath.split('/').filter(Boolean);
  const fileName = segments.pop();
  const dirHandle = await resolveDirectoryHandle(rootHandle, segments.join('/'));
  return dirHandle.getFileHandle(fileName);
}

export async function readLocalFileHandle(fileHandle, displayPath) {
  const file = await fileHandle.getFile();
  if (file.size > MAX_LOCAL_FILE_BYTES) {
    throw new Error(`File exceeds maximum allowed size of ${MAX_LOCAL_FILE_BYTES} bytes.`);
  }
  const ext = getExtension(file.name);
  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file extension '.${ext}'.`);
  }
  const buffer = await file.arrayBuffer();
  const content = new TextDecoder('utf-8').decode(buffer);
  const version = await sha256Hex(buffer);

  return {
    name: file.name,
    path: displayPath || file.name,
    extension: ext,
    language: getLanguage(ext),
    content,
    encoding: 'UTF-8',
    size: file.size,
    lastModified: new Date(file.lastModified).toISOString(),
    version,
  };
}

export async function saveLocalFileHandle(fileHandle, content, expectedVersion) {
  // Verify permission
  if (fileHandle.queryPermission) {
    const perm = await fileHandle.queryPermission({ mode: 'readwrite' });
    if (perm !== 'granted') {
      const requested = await fileHandle.requestPermission({ mode: 'readwrite' });
      if (requested !== 'granted') {
        throw new Error('Write permission was denied for this local file.');
      }
    }
  }

  // Conflict detection against current file on disk
  if (expectedVersion) {
    const currentFile = await fileHandle.getFile();
    const currentHash = await sha256Hex(await currentFile.arrayBuffer());
    if (currentHash !== expectedVersion) {
      const err = new Error('This local file was modified externally since you opened it.');
      err.status = 409;
      throw err;
    }
  }

  const bytes = new TextEncoder().encode(content);
  if (bytes.byteLength > MAX_LOCAL_FILE_BYTES) {
    throw new Error(`Content exceeds maximum allowed size of ${MAX_LOCAL_FILE_BYTES} bytes.`);
  }

  const writable = await fileHandle.createWritable();
  await writable.write(bytes);
  await writable.close();

  const updated = await fileHandle.getFile();
  const version = await sha256Hex(bytes.buffer);
  return {
    size: updated.size,
    lastModified: new Date(updated.lastModified).toISOString(),
    version,
  };
}

export async function saveLocalFileAs(content, suggestedName = 'untitled.txt') {
  const handle = await window.showSaveFilePicker({
    suggestedName,
    types: [
      {
        description: 'Supported Text & Config Files',
        accept: {
          'text/plain': ['.txt'],
          'application/json': ['.json'],
          'application/x-yaml': ['.yaml', '.yml'],
          'application/xml': ['.xml'],
        },
      },
    ],
  });

  await saveLocalFileHandle(handle, content, null);
  const doc = await readLocalFileHandle(handle, handle.name);
  return { handle, doc };
}
