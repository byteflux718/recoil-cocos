// 依序跑幾項指令，一項失敗也會把其他的跑完。check 和 cocos-full 共用。
import { spawn } from 'node:child_process';

export type Job = readonly [name: string, command: string];
const run = (command: string): Promise<{ code: number; text: string }> => new Promise((done) => {
  const p = spawn('bash', ['-c', command], { env: { ...process.env, NO_COLOR: '1' } });
  let text = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (d: Buffer) => (text += d.toString()));
  p.on('close', (code) => done({ code: code ?? 1, text }));
});

/** 跑完印出每一項的結果，失敗的附上內容；回傳有沒有全部通過。執行機記憶體小，又和別的專案共用，所以沒寫 atOnce 時一次只跑一項 */
export async function pool(jobs: readonly Job[], keep?: (name: string, text: string, ok: boolean, seconds: number) => void, atOnce = 1): Promise<boolean> {
  const t0 = Date.now();
  const failed: string[] = [];
  const todo = [...jobs];
  await Promise.all(Array.from({ length: atOnce }, async () => {
    for (let job = todo.shift(); job; job = todo.shift()) {
      const [name, command] = job;
      const t = Date.now();
      const { code, text } = await run(command);
      const seconds = (Date.now() - t) / 1000;
      keep?.(name, text, !code, seconds);
      console.log(`${code ? '失敗' : '通過'}  ${name}（${seconds.toFixed(1)} 秒）`);
      if (!code) continue;
      failed.push(name);
      console.log(text.trim().split('\n').map((l) => `      ${l}`).join('\n'));
    }
  }));
  console.log(`\n${failed.length ? `沒過：${failed.join('、')}` : `${jobs.length} 項全部通過`}，${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
  return !failed.length;
}
