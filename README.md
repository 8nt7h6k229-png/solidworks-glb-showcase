# SolidWorks GLB Showcase

公開的 SolidWorks GLB 客戶檢視頁，支援桌機與手機瀏覽。

- 旋轉、縮放、平移、六面視角及全螢幕
- 零件樹、搜尋、零件高亮
- 兩點網格直線量測及 X/Y/Z 剖切
- 依 GLB 零件名稱彙總 BOM 並匯出 CSV
- Three.js 從 jsDelivr 載入，瀏覽時需要網路連線

## 一鍵新增模型

1. 在 Windows 安裝 Python 3、Git 與 GitHub CLI，並登入 GitHub（`gh auth login`）。
2. 使用 Git clone 此 repository；首次登入若 Git 推送未設定，可執行一次 `gh auth setup-git`。
3. 在本機 clone 根目錄雙擊 `upload_glb_to_pages.py`。
4. 選擇 `.glb`，按「上傳並發布」。程式會更新 Pages、推送到 `main`，並複製該模型專屬 REVIEW 連結。

同名但內容不同的 GLB 會自動改用帶時間的檔名，保留舊模型。每個模型連結會固定指向其 GLB，即使稍後再上傳新模型也不會變更。

此 repository 為公開庫。任何人可瀏覽、下載已上傳的 GLB；請勿放入機密或未授權公開的工程資料。
