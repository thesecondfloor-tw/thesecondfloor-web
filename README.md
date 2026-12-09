# thesecondfloor-web（貳樓居 P2.1 官方網站）

純靜態中英雙語官網 + AI 可讀（GEO）結構，部署於 Cloudflare Pages（`https://secondfloorstay.com`），與地端 PMS 完全隔離。

## 1. 替換實景照（自動去 EXIF / GPS 轉 WebP）
將實景照放入 `raw_photos/`（命名為 `hero-main.jpg`、`room-twin.jpg`、`room-deluxe.jpg`、`room-double.jpg`），執行：
```bash
python3 scripts/prep_photos.py
```

## 2. 本機預覽
```bash
python3 -m http.server 8090 --bind 127.0.0.1
```
開啟 `http://127.0.0.1:8090/` 與 `http://127.0.0.1:8090/en/` 檢查桌機與手機版。

## 3. 部署至 Cloudflare Pages
- 推送至獨立 GitHub repo（`thesecondfloor-web`）
- Cloudflare Pages 連結該 repo（Framework preset: `None`，Build command 留空，Output directory: `/`）
- Custom Domain 綁定 `secondfloorstay.com`（不影響既有 `ical.` / `checkin.` / `line.` Tunnel 路由）
