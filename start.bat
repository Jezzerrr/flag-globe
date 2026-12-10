@echo off
rem Dubbelklik om de wereldbol te starten.
rem Werkt ook als je dit bestand naar je bureaublad kopieert: dan zoekt het de map in Projects op.
title Vlaggen van de wereld
set "APP=%~dp0"
if not exist "%APP%serve.py" set "APP=%USERPROFILE%\Projects\flag-globe\"
if not exist "%APP%serve.py" (
  echo De map flag-globe is niet gevonden.
  echo Verwacht op: %USERPROFILE%\Projects\flag-globe
  pause
  exit /b 1
)
where python >nul 2>nul
if %errorlevel%==0 (
  python "%APP%serve.py"
) else (
  py "%APP%serve.py"
)
if errorlevel 1 (
  echo.
  echo Starten is niet gelukt. Staat Python op deze computer?
  pause
)
