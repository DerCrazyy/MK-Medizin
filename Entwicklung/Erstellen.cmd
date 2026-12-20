@echo off
setlocal
cd /d "%~dp0.."
"%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /win32icon:Entwicklung\Klinikakte.ico /out:Klinikakte.exe /reference:System.Windows.Forms.dll /reference:System.Drawing.dll Entwicklung\Start.cs
if errorlevel 1 exit /b 1
"Laufzeit\python.exe" -I -B "Entwicklung\Inventar.py"
