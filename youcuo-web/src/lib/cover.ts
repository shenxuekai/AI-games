import 'server-only';
import sharp from 'sharp';
import { FormError } from '@arcade-server/forms';

export async function readAvatar(form:FormData) {
  const file=form.get('avatar');
  if (!file || (typeof file!=='string' && !file.size && !file.name)) return;
  if (typeof file==='string' || !file.size || file.size>2*1024*1024 || form.has('remove')) {
    throw new FormError('请选择上传 2 MB 以内的图片或移除头像。');
  }
  try {
    const input=sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:16_000_000,failOn:'warning'});
    const meta=await input.metadata();
    if (!['png','jpeg','webp'].includes(meta.format) || (meta.pages??1)!==1) throw new Error();
    return await input.rotate().resize(192,192,{fit:'cover'}).webp({quality:84}).toBuffer();
  } catch {throw new FormError('请选择 1600 万像素以内的静态 PNG、JPEG 或 WebP 头像。');}
}

export async function readCover(form: FormData) {
  const file = form.get('cover');
  if (file === null || (typeof file !== 'string' && !file.name && !file.size)) return;
  if (typeof file === 'string' || !file.size || file.size > 2 * 1024 * 1024) {
    throw new FormError('请上传不超过 2 MB 的封面。');
  }
  if (form.has('remove')) throw new FormError('请选择上传新封面或恢复默认封面中的一项。');

  try {
    const source = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 16_000_000, failOn: 'warning' });
    const metadata = await source.metadata();
    if (!['jpeg', 'png', 'webp'].includes(metadata.format) || (metadata.pages ?? 1) !== 1) {
      throw new Error('Unsupported image');
    }
    return await source.rotate().resize(1600, 900, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86 }).toBuffer();
  } catch {
    throw new FormError('无法读取封面，请使用 1600 万像素以内的静态 PNG、JPEG 或 WebP 图片。');
  }
}
