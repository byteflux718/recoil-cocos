// 打包之後加上自己的東西：載入畫面、抖音的音樂檔。改動 Cocos 產生的檔案都集中在這裡，找不到要改的地方就報錯。
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixPage, pick } from './page.mjs';

const own = join(dirname(fileURLToPath(import.meta.url)), '..', 'platform');
const swap = (text, from, to) => {
  if (!text.includes(from)) throw new Error(`打包的內容和預期不同，找不到：${from.slice(0, 60)}`);
  return text.replace(from, () => to);
};
/** 在 Windows 打包的檔案是另一種換行，先統一 */
const edit = (file, f) => writeFileSync(file, f(readFileSync(file, 'utf8').replace(/\r\n/g, '\n')));

/** 抖音的包沒有開啟畫面，照微信的順序接上：每做完一步就往前走 */
const LOAD = `    System.import('./application.js').then(({ Application }) => {
        return new Application();
    }).then((application) => {
        return onApplicationCreated(application);
    }).catch((err) => {`;
const LOAD2 = `    const firstScreen = require('./first-screen');
    firstScreen.start('default', 'default', 'false').then(() => {
        return System.import('./application.js');
    }).then((module) => {
        return firstScreen.setProgress(0.2).then(() => new module.Application());
    }).then((application) => {
        return onApplicationCreated(application);
    }).catch((err) => {`;
const INIT = `        return System.import('cc').then((cc) => {
            require('./engine-adapter');
            return application.init(cc);
        }).then(() => { return application.start(); });`;
const INIT2 = `        return System.import('cc').then((cc) => firstScreen.setProgress(0.7).then(() => cc)).then((cc) => {
            require('./engine-adapter');
            return application.init(cc);
        }).then(() => firstScreen.end()).then(() => application.start());`;

export function dress(dir, platform) {
  const web = platform.startsWith('web');
  cpSync(join(own, 'boot'), join(dir, 'boot'), { recursive: true });
  // Cocos 的標誌留著，只把時間縮到官方文件寫的最短值（0.5 秒）
  edit(join(dir, 'src/settings.json'), (s) => {
    const o = JSON.parse(s);
    if (!o.splashScreen?.logo) throw new Error('標誌畫面的設定和預期不同');
    o.splashScreen.totalTime = 500;
    // 標誌本身不動，只把底色從接近全黑換成和載入畫面一樣，前後才不會閃黑
    o.splashScreen.background = { type: 'color', color: { x: 42 / 255, y: 33 / 255, z: 99 / 255, w: 1 } };
    return JSON.stringify(o);
  });
  if (web) {
    // 進度條照檔案大小算，所以要知道開啟時會讀哪些、各多大
    const sizes = {};
    (function walk(at) {
      for (const f of readdirSync(join(dir, at), { withFileTypes: true })) {
        const path = at ? `${at}/${f.name}` : f.name;
        if (f.isDirectory()) walk(path);
        else if (/^(index\.js|application\.js|cocos-js\/cc\.js|src\/|assets\/\w+\/(index\.js|config\.json)$)/.test(path)) sizes[path] = statSync(join(dir, path)).size;
      }
    })('');
    edit(join(dir, 'index.html'), (s) => fixPage(s, sizes));
    return;
  }
  writeFileSync(join(dir, 'first-screen.js'), swap(readFileSync(join(own, 'first-screen.js'), 'utf8'), '/*PICK*/', `const pick = ${pick};`));
  if (platform === 'bytedance-mini-game') {
    edit(join(dir, 'game.js'), (s) => swap(swap(s, LOAD, LOAD2), INIT, INIT2));
    mkdirSync(join(dir, 'audio'), { recursive: true });
    cpSync(join(own, platform, 'audio'), join(dir, 'audio'), { recursive: true });
  } else {
    if (!readFileSync(join(dir, 'game.js'), 'utf8').includes('firstScreen.setProgress(0.6)')) throw new Error('微信的 game.js 和預期不同');
    // 只有內建的開啟畫面會用到這兩張
    for (const f of ['logo.png', 'slogan.png']) if (existsSync(join(dir, f))) rmSync(join(dir, f));
  }
}
