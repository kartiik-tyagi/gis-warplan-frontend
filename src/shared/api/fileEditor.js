import { get, post, put } from './http';

export function listFiles(path = '', search = '') {
  const params = new URLSearchParams();
  if (path) params.set('path', path);
  if (search) params.set('search', search);
  const qs = params.toString();
  return get(`/file-editor/list${qs ? `?${qs}` : ''}`);
}

export function readFile(path) {
  const params = new URLSearchParams({ path });
  return get(`/file-editor/read?${params.toString()}`);
}

export function saveFile({ path, content, expectedVersion, forceSave = false }) {
  return put('/file-editor/save', { path, content, version: expectedVersion, forceSave });
}

export function saveFileAs({ path, content, overwrite = false, forceSave = false }) {
  return post('/file-editor/save-as', { path, content, overwrite, forceSave });
}

export function validateFile({ format, content }) {
  return post('/file-editor/validate', { format, content });
}
