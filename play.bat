@echo off
chcp 65001 >nul
title RANDOMIZER ONLINE — Game Launcher
cd /d "%~dp0"
node scripts\dev-all.mjs
if errorlevel 1 (
  echo.
  pause
)
