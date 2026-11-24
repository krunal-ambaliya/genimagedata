@echo off
echo ====================================================
echo Starting Timect Catalog AI Automation Studio...
echo ====================================================
echo Serving API & React App at: http://localhost:8000
echo.
start http://localhost:8000
.\venv\Scripts\python.exe server.py
