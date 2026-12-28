// 畫面上的字都要放在語言表（assets/scripts/lang/），不能直接寫在程式裡，不然換語言時會漏掉。
// 找兩種：程式裡有中文的字串；直接把字串交給「寫字」的函式。註解和 new Error 裡的不算。
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
const root = fileURLToPath(new URL('../assets/scripts/', import.meta.url));
/** 從網頁版原封不動複製過來的，裡面的字顯示之前會換成語言表的（見 lang/index.ts） */
const COPIED = /^(lang|sim)\/|^fx\/effects\.ts$/;
/** 會把字放到畫面上的函式：第幾個參數是字 */
const WRITES = { Words: 0, text: 0, wrap: 0, primary: 1, second: 1, ghost: 1, say: 0 };
let bad = 0;
for (const name of readdirSync(root, { recursive: true }).map((f) => f.replace(/\\/g, '/')).filter((f) => f.endsWith('.ts') && !COPIED.test(f))) {
  const f = ts.createSourceFile(name, readFileSync(root + name, 'utf8'), ts.ScriptTarget.Latest, true);
  const tell = (n, why) => {
    bad++;
    console.log(`${name}:${f.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${why} ${n.getText().slice(0, 60)}`);
  };
  const literal = (n) => ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n);
  const walk = (n) => {
    if (ts.isNewExpression(n) && n.expression.getText() === 'Error') return;
    if (literal(n) && /[\u3400-\u9fff]/.test(n.getText())) tell(n, '字串裡有中文');
    if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
      const at = WRITES[n.expression.getText().split('.').pop()];
      const a = at === undefined ? undefined : n.arguments?.[at];
      // 只有數字、符號、單一字母的不用翻譯
      if (a && literal(a) && /[A-Za-z]{2}/.test(a.getText().replace(/\$\{[^}]*\}/g, ''))) tell(a, '直接寫了字');
    }
    ts.forEachChild(n, walk);
  };
  walk(f);
}
if (bad) console.log('上面這些字要搬到 assets/scripts/lang/');
process.exit(bad ? 1 : 0);
