// 用命令列叫 Cocos Creator 打包。用法：node ci/build.mjs <編輯器資料夾> <平台> [上限分鐘]
// 編輯器的離開碼 36 才是成功；編輯器也可能打包完不結束，所以有時間上限，最後以產物為準。
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [, , editor, platform, minutes = '15'] = process.argv;
const out = join(root, 'out');
mkdirSync(out, { recursive: true });

function find(dir, depth = 3) {
  const want = process.platform === 'win32' ? 'CocosCreator.exe' : 'CocosCreator.app';
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, f.name);
    if (f.name === want) return process.platform === 'win32' ? p : join(p, 'Contents/MacOS/CocosCreator');
    if (f.isDirectory() && depth && !f.name.endsWith('.app')) {
      const q = find(p, depth - 1);
      if (q) return q;
    }
  }
  return null;
}
const exe = find(resolve(editor));
if (!exe) throw new Error('找不到編輯器執行檔');

const config = join(root, 'ci', `${platform}.json`);
const args = ['--project', root, '--build', `configPath=${config}`];
console.log(exe, args.join(' '));
const log = createWriteStream(join(out, `${platform}.log`));
const t0 = Date.now();
const since = () => ((Date.now() - t0) / 1000).toFixed(1);
// 限制核心數，編輯器會沿用這支腳本的設定
const cpus = Number(process.env.CPUS ?? 0);
if (cpus && process.platform === 'win32') {
  spawnSync('powershell', ['-NoProfile', '-Command', `$p=Get-Process -Id ${process.pid}; $p.ProcessorAffinity=${2 ** cpus - 1}; "核心遮罩 $($p.ProcessorAffinity)"`], { stdio: 'inherit' });
}
const p = spawn(exe, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
for (const s of [p.stdout, p.stderr]) {
  let rest = '';
  s.on('data', (d) => {
    const lines = (rest + d).split(/\r?\n/);
    rest = lines.pop();
    for (const l of lines) if (l.trim() && !l.includes('accelerator_util')) {
      const text = `[${since().padStart(6)}] ${l.slice(0, 600)}`;
      log.write(`${text}\n`);
      console.log(text);
    }
  });
}
let late = false;
const kill = () => (process.platform === 'win32' ? spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F']) : p.kill('SIGKILL'));
/** 停在哪個畫面，截圖最清楚：例如跳出登入或錯誤視窗 */
const shot = (name) => {
  const file = join(out, `${platform}-${name}.png`);
  if (process.platform === 'win32') {
    spawnSync('powershell', ['-NoProfile', '-Command',
      `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.SystemInformation]::VirtualScreen; $m=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($m); $g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $m.Save('${file}')`], { stdio: 'inherit', timeout: 30000 });
  } else spawnSync('screencapture', ['-x', file], { timeout: 30000 });
};
const early = setTimeout(() => shot('45s'), 45000);
const timer = setTimeout(() => {
  late = true;
  shot('timeout');
  kill();
}, Number(minutes) * 60000);

const code = await new Promise((done) => {
  p.on('error', (e) => { console.log(e); done(-1); });
  p.on('exit', (c, s) => done(c ?? s));
});
clearTimeout(early);
clearTimeout(timer);
// 編輯器結束後，它開的子程序可能還在，並佔著輸出管道讓這支腳本停不下來
if (process.platform === 'win32') spawnSync('taskkill', ['/IM', 'CocosCreator.exe', '/T', '/F'], { stdio: 'ignore' });
p.stdout.destroy();
p.stderr.destroy();
log.end();

const made = join(root, 'build', platform);
// 官方網頁範本裡有瀏覽器不認得的 minimal-ui，會在主控台報錯；標題也換成遊戲名稱
const page = join(made, 'index.html');
if (existsSync(page)) writeFileSync(page, readFileSync(page, 'utf8').replace(/,minimal-ui=true/, '').replace(/<title>.*?<\/title>/, '<title>後座力：反方向</title>'));
let bytes = 0;
let files = 0;
(function walk(d) {
  if (!existsSync(d)) return;
  for (const f of readdirSync(d, { withFileTypes: true })) {
    if (f.isDirectory()) walk(join(d, f.name));
    else {
      files++;
      bytes += statSync(join(d, f.name)).size;
    }
  }
})(made);
const result = { platform, os: process.platform, code, timedOut: late, seconds: Number(since()), files, bytes };
writeFileSync(join(out, `${platform}.json`), JSON.stringify(result));
console.log('結果', JSON.stringify(result));
// 需要的檔案都在才算成功，不能只看離開碼
const need = platform.startsWith('web') ? ['index.html'] : ['game.js', 'game.json'];
const missing = need.filter((f) => !existsSync(join(made, f)));
if (code !== 36 || missing.length) {
  console.log(`::error::打包失敗：離開碼 ${code}，缺少 ${missing.join('、') || '無'}`);
  process.exit(1);
}
process.exit(0);
