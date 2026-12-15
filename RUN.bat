@echo off
setlocal EnableExtensions DisableDelayedExpansion
title SmartFace - Python and MongoDB
pushd "%~dp0" || goto :missing
if not exist "runtime\python\python.exe" goto :missing
if not exist "app.py" goto :missing
if not exist "public\models\face_recognition_model-shard2" goto :missing
echo Starting SmartFace with Python and MongoDB...
"runtime\python\python.exe" -B -u app.py --open
set "result=%errorlevel%"
popd
if not "%result%"=="0" pause
exit /b %result%
:missing
echo Right-click the ZIP and choose Extract All. Open RUN.bat in that extracted folder.
pause
exit /b 1
