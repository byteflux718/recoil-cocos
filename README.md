# 後座力：Cocos Creator 試驗

往哪開槍，就往反方向飛。試玩網址：https://byteflux718.github.io/recoil-cocos/

- `web/`：打包好的網頁版。試玩網址放的就是這個資料夾。
- `ci/e2e.mjs`：打開網頁版，用真的觸控或滑鼠走過選單、打完前兩關。`ci/kit.mjs`、`ci/route.mjs` 是它用到的工具。
- `.github/workflows/build.yml`：測試過了才發佈到 GitHub Pages。
- `tests/`、`.github/workflows/tests.yml`：完整的測試，手動觸發，見 `tests/README.md`。測試包在 Release「test-packs」。

新的原始碼不放在這裡。`assets/`、`platform/`、`settings/`、`tools/` 和 `ci/` 裡的其他檔案是第三輪試驗留下的舊版本，不會再更新，也和現在的 `web/` 對不上。

## 網址後面可以加的測試參數

- `#capsule=上,右,寬,高`、`#safe=上,右,下,左`：假的膠囊按鈕和安全區
- `#audio=plain`：假裝平台只有最基本的聲音功能

資料只存在瀏覽器裡，不會上傳。
