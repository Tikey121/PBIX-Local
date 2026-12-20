# PBIX Local

[English](#english) | [Русский](#russian)

**Исходники 1.8.0** · [Сборка и тестирование](app/README.md) · [Движок](src) · [Оболочка](app/src).

**1.8.0 source tree** · [Build and tests](app/README.md) · [Engine](src) · [Desktop app](app/src).

From the repository root with Node.js 24 and npm, run `npm ci`, `npm --prefix app ci`, then `npm run build:app` or `npm run dist:win` on Windows. Run `npm test` for the engine tests.

<a id="english"></a>
## English

**PBIX Local is a fork of [hikashop-nicolas/pbixview](https://github.com/hikashop-nicolas/pbixview) and an offline Power BI report viewer for 64-bit Windows.** It opens PBIX files locally without Power BI Desktop, Node.js, a server, or a permanent internet connection.

The idea behind PBIX Local came from strict corporate restrictions on downloading and installing software. A viewer was needed that requires no installation and can save an interactive report as a **local standalone HTML file** — a single file that works without a server or additional components.

![Version 1.8.0-offline](https://img.shields.io/badge/version-1.8.0--offline-d9df45)
![Windows x64](https://img.shields.io/badge/platform-Windows%20x64-102c2c)
![MIT license](https://img.shields.io/badge/license-MIT-52796f)

<!-- en-release -->
**1.8.0** brings slicers, combined filters and chart selections to **HTML Go**. Keep the dashboard layout and review the calculated results before sharing. The original report is never embedded in Go. [Export guide](docs/export-modes.md).
<!-- end -->

### Features

- Filters, slicers, and cross-filtering between connected visuals.
- Report pages, drill-down, bookmarks, and tooltips.
- Data, measures, and DAX formula viewing.
- Export standard tables (`table` and `tableEx`) to XLSX with active filters applied — up to 1,000,000 rows per export.
- Save an interactive report as a single standalone HTML file.
- Switch between English and Russian without losing the current page, filters, zoom or active tab.
- Open a PBIP project folder or ZIP. The viewer follows the project’s report and model references.

### Screenshots

#### Main window

![PBIX Local main window](docs/screenshots/01-main.png)

#### Sample report

![Store Sales sample report in PBIX Local](docs/screenshots/02-report.png)

*Sample data: [Microsoft Store Sales](https://github.com/microsoft/powerbi-desktop-samples/blob/main/new-power-bi-service-samples/Store%20Sales.pbix), obviEnce ©. The PBIX file is not included in the repository or release.*

#### English interface

![PBIX Local English interface](docs/screenshots/03-english.png)

### Quick start

1. Open the [1.8.0-offline release](https://github.com/Tikey121/PBIX-Local/releases/tag/v1.8.0-offline).
2. Download `PBIX-Local-1.8.0-Offline.zip` and extract it. If you do not need the full package, download only `PBIX-Local-1.8.0-portable.exe`.
3. Run `PBIX-Local-1.8.0-portable.exe`.
4. Click **Open file** or drag a PBIX file into the application window.

For PBIP, choose **Open PBIP folder** or drop a single project folder onto the welcome screen. A `.pbip` file only points to the project resources. Include the `.Report` and local `.SemanticModel` directories, or open a ZIP with the same structure. Try the [Harbor Bakery example](examples/Harbor%20Bakery).

No installation is required. Windows SmartScreen may display a warning because the EXE is not digitally signed. Run the file only after verifying its checksum and only download it from this release.

#### SHA-256 verification

In PowerShell, run the following command in the folder containing the downloaded files:

```powershell
Get-FileHash .\PBIX-Local-1.8.0-portable.exe -Algorithm SHA256
```

Compare the result with [SHA256SUMS.txt](SHA256SUMS.txt).

### Export

See the [export guide with screenshots](docs/export-modes.md) for a comparison of the full, Light, Go and Excel modes.

#### Excel

Use **Excel · visible data only** above the report to preview fully visible cells and printed labels on the current page. Scroll to the relevant rows or focus a visual first. Each checked block goes to a separate sheet. Hidden rows, tooltip values, source metadata, original formulas and the full dataset are excluded. Review the preview before sharing. The existing Excel button on a table exports all filtered rows and includes the Filters sheet.

On a standard report table, click **Excel**. The XLSX file contains rows with the current slicers and cross-filters applied, supported number and date formats, supported conditional formatting colours, column widths, frozen headers, and an autofilter. The **Filters** worksheet contains report details and active conditions.

Excel export preserves dynamic cell formats and handles reserved or duplicate worksheet names. The viewer applies AND conditions across columns and lists each field separately. If it detects an unapplied table filter, such as a multi-column OR, it stops the export and explains why.

Matrix export includes expanded rows and calculated totals. Collapsed descendants are excluded.

#### Standalone HTML

In **HTML Go**, select the blocks to share and click **Prepare filters**. Review the results and exclude unwanted states. Use **+ Add view** for another page. Each view keeps its own restrictions. The standalone viewer uses up to 256 additional states per view. Long lists, complex visuals and some combinations have limited support. Anyone with the file can extract all included results. Go contains no report model.

Choose **HTML Light** to keep the interactive report without the Data, Formulas and Queries tabs. Only the visible-data Excel command is available in Light. **Export HTML and HTML Light include the entire original file.** Hiding navigation does not prevent access to the embedded data.

Click **Export HTML** and confirm that you want to save the **complete PBIX dataset**. The HTML includes rows hidden by the current filters. You can save the current view as the starting point. Data is unencrypted. Protect it the same way as the original report.

### Privacy and limitations

- PBIX files are processed on the local device without being uploaded to the cloud.
- External images, links, and reference data are loaded only after separate permission is granted; an internet connection is required for these resources.
- DirectQuery, live connection, and files encrypted with a sensitivity label cannot be opened locally.
- Full compatibility with every custom AppSource visual is not guaranteed.
- PBIX Local is an independent viewer, not a replacement for Power BI Desktop.

### Release files

| File | Purpose | Size |
| --- | --- | ---: |
| `PBIX-Local-1.8.0-Offline.zip` | EXE, quick instructions, licences, and checksum | 105.4 MB |
| `PBIX-Local-1.8.0-portable.exe` | Portable application only | 104.7 MB |

The release package does not include source code, PBIX files, or test data.

### Licence

PBIX Local modifications are distributed under the [MIT licence](LICENSE), Copyright (c) 2026 Tikey121. The original [pbixview](https://github.com/hikashop-nicolas/pbixview) project is also distributed under the MIT licence; its licence is preserved in [licenses/pbixview-LICENSE.txt](licenses/pbixview-LICENSE.txt). Upstream attribution and third-party notices are available in [NOTICE](NOTICE) and the [licenses](licenses/) directory.

---

<a id="russian"></a>
## Русский

**PBIX Local — форк [hikashop-nicolas/pbixview](https://github.com/hikashop-nicolas/pbixview) и автономный просмотрщик отчётов Power BI для 64-разрядной Windows.** Открывает PBIX локально: без Power BI Desktop, Node.js, сервера и постоянного подключения к интернету.

Идея PBIX Local возникла в условиях жёстких корпоративных ограничений на скачивание и установку программного обеспечения. Понадобился просмотрщик, который не требует установки и позволяет сохранить интерактивный отчёт в **локальный автономный HTML** — одним файлом, без сервера и дополнительных компонентов.

![Версия 1.8.0-offline](https://img.shields.io/badge/version-1.8.0--offline-d9df45)
![Windows x64](https://img.shields.io/badge/platform-Windows%20x64-102c2c)
![Лицензия MIT](https://img.shields.io/badge/license-MIT-52796f)

<!-- ru-release -->
**1.8.0** добавляет срезы, совместные фильтры и выбор на диаграммах в **HTML Go**. Сохраняйте макет дашборда и проверяйте рассчитанные варианты перед отправкой без исходного файла. [Как настроить экспорт](docs/export-modes.md).
<!-- end -->

### Возможности

- Фильтры, срезы и перекрёстная фильтрация связанных визуалов.
- Страницы отчёта, детализация, закладки и всплывающие подсказки.
- Просмотр данных, мер и формул DAX.
- Экспорт обычных таблиц (`table` и `tableEx`) в XLSX с учётом активных фильтров — до 1 000 000 строк за выгрузку.
- Сохранение интерактивного отчёта одним автономным HTML-файлом.
- Переключение RU/EN с сохранением текущей страницы, фильтров, масштаба и активной вкладки.
- Открытие папки проекта PBIP или ZIP с учётом ссылок на отчёт и модель.

### Скриншоты

#### Главный экран

![Главный экран PBIX Local](docs/screenshots/01-main.png)

#### Пример открытого отчёта

![Демонстрационный отчёт Store Sales в PBIX Local](docs/screenshots/02-report.png)

*Демонстрационные данные: [Microsoft Store Sales](https://github.com/microsoft/powerbi-desktop-samples/blob/main/new-power-bi-service-samples/Store%20Sales.pbix), obviEnce ©. PBIX-файл не входит в репозиторий и релиз.*

#### Английский интерфейс

![PBIX Local на английском языке](docs/screenshots/03-english.png)

### Быстрый запуск

1. Откройте [релиз 1.8.0-offline](https://github.com/Tikey121/PBIX-Local/releases/tag/v1.8.0-offline).
2. Скачайте `PBIX-Local-1.8.0-Offline.zip` и распакуйте его. Если архив не нужен, скачайте только `PBIX-Local-1.8.0-portable.exe`.
3. Запустите `PBIX-Local-1.8.0-portable.exe`.
4. Нажмите **«Открыть файл»** или перетащите PBIX в окно программы.

Для PBIP нажмите **«Открыть папку PBIP»** или перетащите папку одного проекта на стартовый экран. Файл `.pbip` содержит только ссылки. Выберите папку с каталогами `.Report` и локальной модели `.SemanticModel` либо откройте ZIP с той же структурой. Для проверки подойдёт [пример Harbor Bakery](examples/Harbor%20Bakery).

Установка не требуется. Если Windows SmartScreen покажет предупреждение, это связано с отсутствием цифровой подписи у EXE. Запускайте файл только после проверки его контрольной суммы и только из этого релиза.

#### Проверка SHA-256

В PowerShell выполните в папке с загруженными файлами:

```powershell
Get-FileHash .\PBIX-Local-1.8.0-portable.exe -Algorithm SHA256
```

Сравните результат с файлом [SHA256SUMS.txt](SHA256SUMS.txt).

### Экспорт

[Сравнение режимов и инструкция со снимками экрана](docs/export-modes.md)

#### Excel

Для передачи части данных нажмите **«Excel · только видимые данные»** над отчётом. Прокрутите таблицу до нужных строк или разверните визуал, проверьте предпросмотр и отметьте нужные блоки. Выгружаются только целиком видимые значения и подписи текущего экрана. Каждый выбранный блок становится отдельным листом. Скрытые строки, исходные формулы, значения из подсказок и служебные листы не добавляются. Кнопка Excel на таблице по-прежнему выгружает все отфильтрованные строки с листом условий.

На обычной таблице отчёта нажмите **Excel**. В XLSX сохраняются строки с учётом текущих срезов и перекрёстных фильтров, поддерживаемые форматы чисел и дат, цвета условного форматирования, ширина столбцов, закреплённые заголовки и автофильтр. Лист **«Фильтры»** содержит сведения об отчёте и активных условиях.

Экспорт сохраняет индивидуальные форматы ячеек и обрабатывает совпадающие и зарезервированные имена листов. Просмотрщик применяет условия AND по разным столбцам и перечисляет поля по отдельности. Если он обнаружит пропущенный фильтр таблицы, например OR между разными столбцами, то остановит экспорт и объяснит причину.

В Excel попадают раскрытые строки матрицы и вычисленные итоги. Свёрнутые дочерние строки исключаются.

#### Автономный HTML

**HTML Go** сохраняет выбранные виды и их оформление. Выберите блоки, нажмите **«Подготовить фильтры»**, проверьте результаты и исключите лишние варианты. Для другой страницы нажмите «+ Ещё вид». На каждый вид доступно до 256 дополнительных вариантов. Длинные списки, сложные визуализации и некоторые сочетания поддерживаются частично. Получатель может извлечь все переданные результаты. Модель в Go отсутствует.

**HTML Light** сохраняет интерактивный отчёт без вкладок «Данные», «Формулы» и «Запросы». В Light остаётся только экранная выгрузка Excel. **В обычном HTML и HTML Light встроен весь исходный файл.** Скрытие навигации не препятствует извлечению данных.

Нажмите **«Экспорт HTML»** и подтвердите сохранение **полного набора данных PBIX**. HTML включает строки, скрытые текущими фильтрами. Текущий вид можно сохранить как начальный. Данные не шифруются и не обезличиваются. Защищайте его так же, как исходный отчёт.

### Приватность и ограничения

- PBIX обрабатывается на локальном устройстве, без загрузки в облако.
- Внешние изображения, ссылки и справочные данные загружаются только после отдельного разрешения; для них нужен интернет.
- DirectQuery, live connection и файлы, зашифрованные sensitivity label, локально не открываются.
- Полная совместимость со всеми пользовательскими визуалами AppSource не гарантируется.
- PBIX Local — независимый просмотрщик, а не замена Power BI Desktop.

### Файлы релиза

| Файл | Назначение | Размер |
| --- | --- | ---: |
| `PBIX-Local-1.8.0-Offline.zip` | EXE, краткая инструкция, лицензии и контрольная сумма | 105,4 МБ |
| `PBIX-Local-1.8.0-portable.exe` | Только переносимое приложение | 104,7 МБ |

Исходный код, PBIX-файлы и тестовые данные в этот пакет не входят.

### Лицензия

Изменения PBIX Local распространяются под [MIT](LICENSE), Copyright (c) 2026 Tikey121. Исходный проект [pbixview](https://github.com/hikashop-nicolas/pbixview) также распространяется под MIT; его лицензия сохранена в [licenses/pbixview-LICENSE.txt](licenses/pbixview-LICENSE.txt). Атрибуция upstream и уведомления сторонних компонентов находятся в [NOTICE](NOTICE) и каталоге [licenses](licenses/).
