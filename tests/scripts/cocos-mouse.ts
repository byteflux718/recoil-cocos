// 滑鼠兩顆鍵一起用：按住左鍵射擊時，右鍵重擊不能讓射擊停下來；放開左鍵才停；選卡、暫停後的狀態也要對。
// 用法：node scripts/cocos-mouse.ts <網頁版資料夾> <chromium|webkit>
import { judge, levelsDone, rig } from './cocos-rig.ts';
type W = any;
const [, , dir, engine] = process.argv as unknown as string[];
const { check, end } = judge(`滑鼠 ${engine}`);
const g = await rig({ dir: dir!, engine: engine!, view: 'desktop', store: { progress: levelsDone(9) } });
const { page, run, frames, settle, press, until, width, height } = g;
/** 走幾格，回傳最後一步收到的按鍵：1 開火、2 重擊 */
const keys = async (): Promise<number> => {
  await settle();
  await frames(3);
  return (await run(() => (window as W).__trial.log.at(-1)?.[2] ?? 0)) as number;
};
let x = width * 0.7;
const move = () => page.mouse.move((x -= 7), height * 0.4);
try {
  await frames(60);
  await g.toMap();
  await press('level2');
  await until('brief', 60);
  await press('go');
  await until('playing', 4);
  await move();
  check('沒按鍵：不開火', (await keys()) === 0);
  await page.mouse.down();
  check('按左鍵：開火', (await keys()) === 1);
  await page.mouse.down({ button: 'right' });
  check('再按右鍵：開火加重擊', (await keys()) === 3);
  await move();
  check('兩鍵按著移動：都還在', (await keys()) === 3);
  await page.mouse.up({ button: 'right' });
  check('放開右鍵：繼續開火', (await keys()) === 1);
  await move();
  check('繼續移動：還在開火', (await keys()) === 1);
  await page.mouse.up();
  check('放開左鍵：停火', (await keys()) === 0);
  await page.mouse.down({ button: 'right' });
  check('只按右鍵：只有重擊', (await keys()) === 2);
  await page.mouse.down();
  await page.mouse.up({ button: 'right' });
  check('先右後左，放開右鍵：開火', (await keys()) === 1);
  await page.mouse.up();
  await move();
  check('全部放開：都停', (await keys()) === 0);
} catch (e) {
  check('跑完', false, String(e).slice(0, 300));
} finally {
  await g.close();
}
end();
