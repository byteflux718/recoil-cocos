import { launch, open, serve } from './kit.mjs';
const s = await serve(process.argv[2]);
const b = await launch('chromium');
const { page, problems } = await open(b, s.url, '390x844');
page.on('console', (m) => console.log(m.type(), m.text().slice(0, 500)));
await page.waitForTimeout(6000);
console.log(problems, s.missing, await page.evaluate(() => [typeof globalThis.__trial, globalThis.__trial?.phase, typeof cc]));
await page.screenshot({ path: process.argv[3] });
await b.close(); s.close();
