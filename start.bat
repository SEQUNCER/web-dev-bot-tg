@echo off
chcp 65001 >nul
title Telegram Bot Server
echo ========================================
echo   Telegram Bot Server
echo ========================================
echo.
echo [INFO] Запуск бота...
echo.
call npm start
if errorlevel 1 (
    echo.
    echo [ERROR] Бот завершился с ошибкой!
    echo Нажмите любую клавишу для выхода...
    pause >nul
) else (
    echo.
    echo [ERROR] Бот unexpectedly stopped
    echo Нажмите любую клавишу для выхода...
    pause >nul
)
