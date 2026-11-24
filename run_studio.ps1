# Timect Catalog AI Automation Studio Launcher
Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "Starting Timect Catalog AI Automation Studio..." -ForegroundColor Yellow
Write-Host "Serving API & React App at: http://localhost:8000" -ForegroundColor Green
Write-Host "====================================================" -ForegroundColor Cyan

Start-Process "http://localhost:8000"
& ".\venv\Scripts\python.exe" server.py
