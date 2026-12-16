import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { storageReport } from '@arcade-server/storage-health.mjs';
import { Activity, HardDrive } from 'lucide-react';
import { localTime } from '@/lib/feedback';

export function StorageHealth() {
  const report=storageReport();
  const warning=report.volumes.some(v=>v.level!=='ok');
  return <section className="glass service-health" aria-label="磁盘空间" role={warning?'alert':undefined}>
    <strong><HardDrive size={17}/>磁盘空间</strong>
    {report.volumes.map(v=><span key={v.label} className="state-tag" data-state={v.level==='ok'?'online':'open'}>
      {v.label} · {v.level==='unknown'?'读取失败':(v.free/1024**3).toFixed(2)+' GiB 可用'}
      {v.level==='critical'?' · 严重不足':v.level==='low'?' · 空间偏低':''}
    </span>)}
    <small>低于 {report.limit} GiB 或 5% 提醒。{warning?'请检查磁盘和备份目录。':''}</small>
  </section>;
}

export async function ServiceHealth() {
  const dir = process.env.AIGAMES_MONITOR_DIR;
  if (!dir) return null;
  try {
    const { at, services, interval } = JSON.parse(await readFile(join(dir, 'status.json'), 'utf8'));
    const latest = Date.parse(at);
    if (!Number.isFinite(latest) || Date.now() - latest > (interval + 20) * 1000) throw new Error('stale');
    return <section className="glass service-health">
      <strong><Activity size={17} aria-hidden />服务监测</strong>
      {(['site', 'assets'] as const).map(key => {
        const { down, failures } = services[key];
        return <span key={key} className="state-tag" data-state={failures ? 'open' : 'online'}>
          {key === 'site' ? '主站' : '游戏资源'} · {down ? '异常' : failures ? '复查中' : '正常'}
        </span>;
      })}
      <small>上次检查 {localTime(latest)}</small>
    </section>;
  } catch {
    return <p className="tool-notice form-error" role="alert">服务监测数据缺失或过期，请检查监测容器。</p>;
  }
}
