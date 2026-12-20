# Сторонние компоненты

- **pbixview 0.0.10 (Tikey121)** — чтение PBIX/PBIT/PBIP, вычисления, интерактивный рендеринг, исправление порядка waterfall и форматированный XLSX-экспорт таблиц с текущими фильтрами. [Исходный проект](https://github.com/hikashop-nicolas/pbixview) распространяется по лицензии MIT. Доработанный движок расположен в `../src/`, лицензия и NOTICE — в `public/licenses/`.
- **ExcelJS 4.4.0** — чтение и проверка книг в тестах, запись XLSX в приложении выполняет собственный модуль на fflate. Источник: https://github.com/exceljs/exceljs. Лицензия MIT сохранена в `public/licenses/`.
- **daxlang** — вычисления DAX, подключается pbixview. Источник: https://github.com/hikashop-nicolas/daxlang.
- **Electron** — оболочка переносимого Windows-приложения и Chromium runtime. Лицензии Electron и Chromium включаются в переносимый ZIP.
- **Manrope** и **IBM Plex Mono** — локально поставляемые шрифты через Fontsource. Лицензии сохранены в `public/licenses/`.
- **Lucide** — иконки интерфейса. Лицензия сохранена в `public/licenses/`.
- **vite-plugin-singlefile** — встраивание JS/CSS в автономный HTML; только сборочная зависимость.
- **electron-builder** — создание portable EXE; только сборочная зависимость.
- **Playwright Core** — автоматическая проверка Chrome и portable EXE; только сборочная зависимость.

Проверочные файлы Microsoft Store Sales, Microsoft Supply Chain Sample, Microsoft Sales & Returns Sample и Harbor Bakery использовались только для локального тестирования и не включены в поставку.
