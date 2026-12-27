# 後座力：Cocos Creator 試驗

只有一關「反方向」。想去哪邊，就往反方向開槍；撿 8 個碎片，出口打開，飛進去就過關。

這是一個實驗：電腦上沒有安裝 Cocos Creator，全部靠 GitHub Actions 的雲端電腦下載編輯器、打包、測試。

## 怎麼運作

- `.github/workflows/build.yml`：打包網頁版、微信小遊戲、抖音小遊戲，用真的瀏覽器測試，再發佈到 GitHub Pages。
- `ci/install.mjs`：從 Cocos 官方網域下載編輯器並核對 SHA-256。網址和校驗值在 `ci/editor.json`。
- `ci/build.mjs`：用命令列打包。離開碼 36 才是成功，也會檢查產物，並有時間上限。
- `ci/page.mjs`：打包後修正網頁：固定用 WebGL 1，WebGL 中斷時自動重新載入。
- `ci/e2e.mjs`：打開網頁版，用真的觸控或滑鼠從頭打到過關。
- `.github/workflows/iphone.yml`、`ci/iphone.mjs`：手動執行，在雲端 Mac 的 iPhone 模擬器裡打到過關並截圖。
- `tools/project.mjs`：產生場景檔和每個素材的 `.meta`。這些平常由編輯器負責，這裡沒有編輯器，所以用程式寫。加了檔案要重新執行。
- `assets/scripts/sim/`：遊戲規則，和網頁版共用，不要在這裡改。
- `assets/scripts/view/`：Cocos 的畫面。

微信和抖音只到打包出檔案為止，沒有上傳，用的是測試用的 AppID。
