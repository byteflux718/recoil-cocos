// 把測試分給很多台電腦同時跑。公開倉庫的 workflow 用，平常不用自己執行。
// 用法：node scripts/cocos-shard.ts <plan|run|sum>，其他用環境變數：
//   ONLY    只跑名字符合的（正規表示式），空的是全部     MACHINES  最多幾台
//   plan    決定要幾台，寫到 $GITHUB_OUTPUT               run  跑第 SHARD 台分到的，測試包在 PACKS
//   sum     把每一台的結果（results/）合起來：少一項、沒過一項都算失敗
// 每一項大約要多久記在 cocos-times.json，用來分得平均；不影響結果。
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ALONE, packJobs, type Item } from './cocos-jobs.ts';
import { pool } from './pool.ts';

const { ONLY = '', MACHINES = '20', SHARD = '0', PACKS = 'packs', AT_ONCE = '3', GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;
interface Done { name: string; ok: boolean; seconds: number }
const TIMES = JSON.parse(readFileSync(new URL('cocos-times.json', import.meta.url), 'utf8')) as Record<string, number>;
const cost = ([name]: Item): number => (TIMES[name] ?? 60) * (ALONE.test(name) ? Number(AT_ONCE) : 1);

const jobs = packJobs(`${PACKS}/web`, `${PACKS}/release`, `${PACKS}/wx`, `${PACKS}/tt`).filter(([name]) => new RegExp(ONLY).test(name));
if (!jobs.length) throw new Error(`沒有符合「${ONLY}」的項目`);
if (new Set(jobs.map(([name]) => name)).size !== jobs.length) throw new Error('有兩項同名，結果會分不清楚');
const total = jobs.reduce((n, j) => n + cost(j), 0);
/** 每一台光是準備就要一分多鐘，所以事情少時不要開太多台 */
const count = Math.min(Number(MACHINES), jobs.length, Math.max(1, Math.ceil(total / (240 * Number(AT_ONCE)))));
/** 久的先分，每次給目前最閒的那一台 */
const split = (): Item[][] => {
  const bins = Array.from({ length: count }, () => ({ sum: 0, list: [] as Item[] }));
  for (const j of [...jobs].sort((a, b) => cost(b) - cost(a) || (a[0] < b[0] ? -1 : 1))) {
    const b = bins.reduce((a, q) => (q.sum < a.sum ? q : a));
    b.list.push(j);
    b.sum += cost(j);
  }
  return bins.map((b) => b.list);
};

const what = process.argv[2];
if (what === 'plan') {
  console.log(split().map((l, i) => `第 ${i} 台：${l.map(([n]) => n).join('、')}`).join('\n'));
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `shards=${JSON.stringify(Array.from({ length: count }, (_, i) => i))}\n`);
} else if (what === 'run') {
  for (const d of ['results/text', 'artifacts/cocos']) mkdirSync(d, { recursive: true });
  const mine = split()[Number(SHARD)]!;
  const done: Done[] = [];
  const keep = (name: string, text: string, ok: boolean, seconds: number): void => {
    done.push({ name, ok, seconds: Math.round(seconds * 10) / 10 });
    writeFileSync(`results/text/${name.replaceAll('/', '-')}.txt`, text);
    writeFileSync(`results/${SHARD}.json`, JSON.stringify(done));
  };
  const [alone, rest] = [mine.filter(([n]) => ALONE.test(n)), mine.filter(([n]) => !ALONE.test(n))];
  let ok = !rest.length || (await pool(rest, keep, Number(AT_ONCE)));
  if (alone.length) ok = (await pool(alone, keep)) && ok;
  process.exit(ok ? 0 : 1);
} else if (what === 'sum') {
  const done = new Map((existsSync('results') ? readdirSync('results') : []).filter((f) => f.endsWith('.json')).flatMap((f) => JSON.parse(readFileSync(`results/${f}`, 'utf8')) as Done[]).map((d) => [d.name, d]));
  const missing = jobs.filter(([n]) => !done.has(n)).map(([n]) => n);
  const failed = jobs.filter(([n]) => done.get(n)?.ok === false).map(([n]) => n);
  const text = [
    `${jobs.length} 項，${jobs.length - missing.length - failed.length} 項通過，${count} 台；加起來 ${Math.round([...done.values()].reduce((n, d) => n + d.seconds, 0) / 60)} 分鐘`,
    failed.length ? `沒過：${failed.join('、')}` : '', missing.length ? `沒跑完：${missing.join('、')}` : '',
    '', '| 項目 | 結果 | 秒 |', '|---|---|---|', ...jobs.map(([n]) => `| ${n} | ${done.has(n) ? (done.get(n)!.ok ? '通過' : '**沒過**') : '**沒跑完**'} | ${done.get(n)?.seconds ?? ''} |`),
  ].filter((l, i) => l || i === 3).join('\n');
  console.log(text);
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${text}\n`);
  writeFileSync('times.json', JSON.stringify(Object.fromEntries([...done.values()].map((d) => [d.name, Math.round(d.seconds)]))));
  process.exit(missing.length || failed.length ? 1 : 0);
} else throw new Error('要寫 plan、run 或 sum');
