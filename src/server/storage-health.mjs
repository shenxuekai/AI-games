import { statfsSync } from 'node:fs';
import { dirname, parse, resolve } from 'node:path';
import { dataDirectory } from './config.mjs';

const gib=1024**3;
export function diskLevel(free,total,limit=5) {
  if (!Number.isFinite(total)||total<=0||!Number.isFinite(free)||free<0) return 'unknown';
  if (free < Math.min(1,limit)*gib || free/total < .02) return 'critical';
  if (free < limit*gib || free/total < .05) return 'low';
  return 'ok';
}

function inspect(path,label,limit) {
  // Before the first scheduled backup, the destination folder may not exist yet.
  for (;;) {
    try {
      const fs=statfsSync(path);
      const bytes=fs.bavail*fs.bsize,total=fs.blocks*fs.bsize;
      return {label,free:bytes,total,level:diskLevel(bytes,total,limit)};
    } catch (error) {
      if (error?.code!=='ENOENT' || path===dirname(path)) return {label,free:0,total:0,level:'unknown'};
      path=dirname(path);
    }
  }
}

export function storageReport() {
  const configured=Number(process.env.AIGAMES_DISK_WARN_GB);
  const limit=configured>=1 && configured<=1024?configured:5;
  const backups=resolve(process.env.AIGAMES_BACKUP_DIR||resolve(dataDirectory,'backups'));
  const locations=[[dataDirectory,'站点数据'],[backups,'备份目录']];
  if (process.platform==='win32') locations.unshift([parse(process.env.SystemRoot||'C:\\Windows').root,'系统盘']);
  const inspected=new Map();
  for(const [path,label] of locations) {
    const key=process.platform==='win32'?parse(path).root.toUpperCase():path;
    const previous=inspected.get(key);
    if (previous) previous.label+=' / '+label;
    else inspected.set(key,inspect(path,label,limit));
  }
  return {limit,volumes:[...inspected.values()]};
}

// Log transitions only. A storage warning must never cause an application restart loop.
export function watchStorage(probe=storageReport,log=console.warn) {
  let previous=new Map();
  return ()=>{
    for(const volume of probe().volumes) {
      const last=previous.get(volume.label)??'ok';
      if (last!==volume.level) log(JSON.stringify({at:new Date().toISOString(),event:volume.level==='ok'?'storage_recovered':'storage_warning',...volume}));
      previous.set(volume.label,volume.level);
    }
  };
}
