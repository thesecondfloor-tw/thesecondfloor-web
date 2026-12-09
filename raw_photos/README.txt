請將手機或相機拍攝的原始實景照放到這個資料夾，並依下列檔名命名（支援 .jpg / .jpeg / .png / .webp）：

- hero-main.jpg    （主視覺：建築外觀或二樓極簡空間）
- room-twin.jpg    （豪華陽台雙人雙床房）
- room-deluxe.jpg  （豪華陽台雙人大床房）
- room-double.jpg  （豪華雙人大床房）

放好後回到專案根目錄執行：
  python3 scripts/prep_photos.py

腳本會自動清除所有 EXIF / GPS 定位資訊、校正方向並轉成 WebP 覆蓋到 assets/img/。
本資料夾內的照片已加入 .gitignore，不會被推送到 GitHub。
