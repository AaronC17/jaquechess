@echo off
title JaqueChess - servidor
cd /d "%~dp0"
set "PORT=8080"
if not exist "stockfish\stockfish-19-lite-single.wasm" call :getsf
echo.
echo   JaqueChess en http://localhost:%PORT%/
echo   Deja esta ventana abierta mientras juegas. Para apagarlo, cierra la ventana.
echo.
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:%PORT%/"
node -v >nul 2>nul && (node "%~dp0servidor.js" %PORT% & goto :fin)
echo   No encontre Node.js: puedes jugar contra la computadora, pero no en linea.
echo   Para jugar en linea contra personas, instala Node.js (version LTS) desde
echo   https://nodejs.org y vuelve a abrir este archivo.
echo.
py -3 -c "import http.server" >nul 2>nul && (py -3 "%~dp0servidor.py" %PORT% & goto :fin)
python -c "import http.server" >nul 2>nul && (python "%~dp0servidor.py" %PORT% & goto :fin)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0servidor.ps1" -Port %PORT%
:fin
echo.
echo   El servidor se detuvo.
pause
exit /b

:getsf
echo.
echo   Descargando Stockfish 19, el motor de analisis. Solo pasa la primera vez...
if not exist "stockfish" mkdir "stockfish"
curl.exe -fsSL --retry 2 -o "stockfish\stockfish-19-lite-single.js" "https://github.com/nmrugg/stockfish.js/releases/download/v19.0.1/stockfish-19-lite-single.js" && curl.exe -fsSL --retry 2 -o "stockfish\stockfish-19-lite-single.wasm" "https://github.com/nmrugg/stockfish.js/releases/download/v19.0.1/stockfish-19-lite-single.wasm"
if errorlevel 1 (
  echo   No se pudo descargar Stockfish. La app usara su motor propio.
  del /q "stockfish\stockfish-19-lite-single.js" "stockfish\stockfish-19-lite-single.wasm" 2>nul
) else (
  echo   Stockfish listo. Licencia GPLv3: https://github.com/official-stockfish/Stockfish
)
exit /b 0
