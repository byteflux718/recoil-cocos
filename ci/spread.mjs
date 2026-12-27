// Cocos 打包時把 [...x] 編譯成 [].concat(x)，x 不是陣列（字串、Set、Map）時結果就錯了，而且不會報錯。
// 這裡先找出來；要改用 Array.from。for...of 沒有這個問題。
import ts from 'typescript';
const file = new URL('tsconfig.json', import.meta.url).pathname;
const cfg = ts.parseJsonConfigFileContent(ts.readConfigFile(file, ts.sys.readFile).config, ts.sys, file.slice(0, file.lastIndexOf('/')));
const program = ts.createProgram(cfg.fileNames, cfg.options);
const checker = program.getTypeChecker();
let bad = 0;
for (const f of program.getSourceFiles()) {
  if (f.isDeclarationFile) continue;
  const walk = (n) => {
    if (ts.isSpreadElement(n) && !checker.isArrayLikeType(checker.getTypeAtLocation(n.expression))) {
      bad++;
      console.log(`${f.fileName}:${f.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${n.getText()}`);
    }
    ts.forEachChild(n, walk);
  };
  walk(f);
}
process.exit(bad ? 1 : 0);
