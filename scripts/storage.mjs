import './app-env.mjs';
import { storageReport } from '../src/server/storage-health.mjs';
const report=storageReport();
for(const {label,level,free,total} of report.volumes) {
  console.log(label,level,level==='unknown'?'无法读取':(free/1024**3).toFixed(2)+' GiB 可用 / '+(total/1024**3).toFixed(2)+' GiB');
  if(level!=='ok') process.exitCode=1;
}
