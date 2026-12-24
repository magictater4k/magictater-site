@echo off
rem MagicTater site: refresh the streams/videos list, then serve the site at http://localhost:8000
cd /d "%~dp0"
echo Updating latest streams and videos...
python tools\update-feed.py 2>nul || py tools\update-feed.py
start "" http://localhost:8000
python -m http.server 8000 || py -m http.server 8000
