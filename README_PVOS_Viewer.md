# PVOS Viewer 升級套件

## 套件內容
- `index.html`：PVOS Viewer 主介面
- `src/main.js`：Three.js、GLB 載入、OrbitControls、六面視角、正投影/透視、線框模式
- `src/viewer.css`：桌機、平板、手機響應式介面

## 部署方式
1. 將 ZIP 解壓縮。
2. 將 `index.html` 覆蓋 Repository 根目錄原本的 `index.html`（若原本沒有，直接新增）。
3. 將 `src` 資料夾整個上傳至 Repository 根目錄。
4. 保留既有的 `組合件.glb`，必須與 `index.html` 位於同一層，檔名大小寫及中文名稱完全一致。
5. Commit 到 GitHub Pages 使用的分支（通常是 `main`）。
6. 等待 GitHub Pages 部署完成，重新整理網站。

## 已實作功能
- 360° 旋轉、滾輪縮放、滑鼠右鍵平移
- 前、後、左、右、上、下六面視角
- 等角視角及模型適配
- 透視投影 / 正投影切換
- 線框模式
- 全螢幕
- 手機觸控與響應式版面
- 載入進度及錯誤提示

## 注意
- Three.js 使用 jsDelivr CDN，瀏覽器需可連線至 CDN。
- GLB 是三角網格，不等同 SOLIDWORKS 原生 B-Rep；精細程度取決於匯出網格設定。
- GitHub 公開 Repository 中的 GLB 可被下載，不適合存放機密工程模型。
- 本版尚未包含零件樹、點選零件高亮、尺寸量測、剖切及 BOM；這些可作為下一階段功能。
