import { load as loadYaml, dump as dumpYaml } from 'js-yaml';

export function formatJson(content) {
  const parsed = JSON.parse(content);
  return JSON.stringify(parsed, null, 2) + '\n';
}

export function minifyJson(content) {
  const parsed = JSON.parse(content);
  return JSON.stringify(parsed);
}

export function formatYaml(content) {
  const parsed = loadYaml(content);
  return dumpYaml(parsed, { indent: 2, lineWidth: 100, noRefs: true });
}

export function formatXml(content) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(content, 'application/xml');
  const parseErr = doc.querySelector('parsererror');
  if (parseErr) {
    throw new Error(parseErr.textContent?.trim() || 'Invalid XML');
  }

  const normalized = content
    .replace(/>\s*</g, '><')
    .replace(/(>)(<)(\/*)/g, '$1\n$2$3');

  let indent = 0;
  const lines = normalized.split('\n');
  const formatted = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^<\/.+>/.test(line)) {
      indent = Math.max(0, indent - 1);
    }
    formatted.push('  '.repeat(indent) + line);
    if (
      /^<[^!?/][^>]*[^/]>$/.test(line) &&
      !/^<([^>\s]+)[^>]*>.*<\/\1>$/.test(line)
    ) {
      indent += 1;
    }
  }
  return formatted.join('\n') + '\n';
}

export function formatDocument(extension, content) {
  const ext = (extension || '').toLowerCase();
  if (ext === 'json') return formatJson(content);
  if (ext === 'yaml' || ext === 'yml') return formatYaml(content);
  if (ext === 'xml') return formatXml(content);
  return content;
}

export function supportsFormatting(extension) {
  const ext = (extension || '').toLowerCase();
  return ext === 'json' || ext === 'yaml' || ext === 'yml' || ext === 'xml';
}

export function formatBytes(bytes) {
  if (bytes == null) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
