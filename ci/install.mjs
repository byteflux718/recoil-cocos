// 從 Cocos 官方網域下載編輯器、核對校驗值、解壓縮。用法：node ci/install.mjs <安裝資料夾>
// 有快取時資料夾已經在，直接跳過。
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dir = resolve(process.argv[2]);
const info = JSON.parse(readFileSync(new URL('./editor.json', import.meta.url), 'utf8'))[process.platform];
if (new URL(info.url).hostname !== 'download.cocos.com') throw new Error('只能從官方網域下載');
if (existsSync(dir) && readdirSync(dir).length) {
  console.log('編輯器已經在快取裡');
  process.exit(0);
}
mkdirSync(dir, { recursive: true });
const zip = `${dir}.zip`;
const timed = async (name, f) => {
  const t = Date.now();
  await f();
  console.log(`時間 ${name}：${((Date.now() - t) / 1000).toFixed(1)} 秒`);
};
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} 結束碼 ${r.status}`);
};
await timed('下載', () => run('curl', ['-fsSL', '--retry', '3', '--max-time', '1500', '-o', zip, info.url]));
await timed('核對', async () => {
  const size = statSync(zip).size;
  const h = createHash('sha256');
  for await (const c of createReadStream(zip)) h.update(c);
  const got = h.digest('hex');
  console.log(`網址 ${info.url}\n大小 ${size}\nSHA-256 ${got}`);
  if (size !== info.size) throw new Error('大小不對');
  if (info.sha256 && info.sha256 !== got) throw new Error('校驗值不對');
  if (!info.sha256) console.log('::warning::還沒有記下校驗值，把上面這個填進 ci/editor.json');
});
await timed('解壓縮', () => (process.platform === 'win32' ? run('7z', ['x', '-y', '-bso0', '-bsp0', `-o${dir}`, zip]) : run('ditto', ['-x', '-k', zip, dir])));
rmSync(zip);
console.log(readdirSync(dir).map((f) => join(dir, f)).join('\n'));
