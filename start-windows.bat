@echo off
REM Opens two windows: the API server and the app. Run this from the vsla-hub folder.
cd /d "%~dp0"
start "VSLA API" cmd /k "cd server && npm install && npm run dev"
start "VSLA App" cmd /k "cd app && npm install && npx expo start -c"
echo.
echo Two windows opened. Wait for "VSLA API running" in the first, then press w in the second for web.
