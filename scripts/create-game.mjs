import { writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { gameTemplate, templateName } from '../src/server/game-template.mjs';

const [name = 'star-garden.html', title = templateName] = process.argv.slice(2);
const destination = resolve(name);
try {
  const format = extname(name).slice(1).toLowerCase();
  await writeFile(destination, gameTemplate(title, format), { flag: 'wx' });
  console.log(`已生成 ${destination}\n上传时选择「分」「越大越好」，在管理后台预览并完成一局。`);
} catch (error) {
  console.error(error.code === 'EEXIST' ? '文件已存在，请换一个文件名。' : error.message);
  process.exitCode = 1;
}
