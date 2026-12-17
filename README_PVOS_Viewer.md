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
- GLB 節點零件樹、名稱搜尋及點選高亮
- 兩點網格直線距離量測（GLB 單位按公尺換算）
- X/Y/Z 軸剖切及位置調整
- 依零件名稱統計的 BOM，可匯出 CSV

## 新增客戶 REVIEW 模型

在 Windows 本機 clone 根目錄雙擊 `upload_glb_to_pages.py`，選取 GLB 後按「上傳並發布」。程式會：

- 將模型加入 Repository 根目錄；若同名檔內容不同，會另取時間戳檔名保留舊檔。
- 更新展示頁預設模型及資源快取版本，提交並推送到 `main`。
- 等待 GitHub Pages 建置，產生並複製該模型專屬 REVIEW 連結。

需要已安裝 Git、Python 3 與 GitHub CLI，並在 GitHub CLI 完成登入。Repository 為公開庫，客戶免登入可瀏覽，任何人也能下載 GLB。

## 注意
- Three.js 使用 jsDelivr CDN，瀏覽器需可連線至 CDN。
- GLB 是三角網格，不等同 SOLIDWORKS 原生 B-Rep；精細程度取決於匯出網格設定。
- 零件樹與 BOM 依 GLB 內的節點名稱及網格實例建立；匯出時若零件未分件或名稱遺失，頁面無法還原原生 CAD 結構。BOM 數量代表網格實例數，不包含 SOLIDWORKS 屬性欄位。
- 量測為 GLB 網格表面兩點間的直線距離，剖切與量測只供視覺檢查；結果不能取代 CAD 尺寸、加工尺寸或工程審查。
- GitHub 公開 Repository 中的 GLB 可被下載，不適合存放機密工程模型。
