import { extname } from 'node:path';

/** @param {string} path */
export function isBundlePath(path) {
  return path.length <= 240 && path.split('/').every((part) =>
    part && part !== '.' && part !== '..' && !/[\\:\u0000-\u001f\u007f]/u.test(part));
}

/** @param {string} pathname */
export function decodeBundlePath(pathname) {
  try {
    const parts = pathname.split('/').map((part) => decodeURIComponent(part));
    const path = parts.join('/');
    return !parts.some((part) => part.includes('/')) && isBundlePath(path) ? path : null;
  } catch {
    return null;
  }
}

const mediaTypes = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.htm', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'], ['.json', 'application/json'],
  ['.txt', 'text/plain; charset=utf-8'], ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'], ['.gif', 'image/gif'], ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'], ['.webp', 'image/webp'], ['.avif', 'image/avif'],
  ['.ico', 'image/x-icon'], ['.ogg', 'audio/ogg'], ['.mp3', 'audio/mpeg'],
  ['.wav', 'audio/wav'], ['.m4a', 'audio/mp4'], ['.aac', 'audio/aac'],
  ['.webm', 'video/webm'], ['.mp4', 'video/mp4'], ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'], ['.ttf', 'font/ttf'], ['.otf', 'font/otf'],
]);

/** @param {string} path */
export function contentTypeFor(path) {
  return mediaTypes.get(extname(path).toLowerCase()) ?? 'application/octet-stream';
}
