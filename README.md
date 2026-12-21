# PBIX Local

[English](#english) | [Русский](#russian)

**Исходники 3.0.0** · [Сборка и тестирование](app/README.md) · [Движок](src) · [Оболочка](app/src).

**3.0.0 source tree** · [Build and tests](app/README.md) · [Engine](src) · [Desktop app](app/src).

From the repository root with Node.js 24 and npm, run `npm ci`, `npm --prefix app ci`, then `npm run build:app` or `npm run dist:win` on Windows. Run `npm test` for the engine tests.

<a id="english"></a>
## English

**PBIX Local is a fork of [hikashop-nicolas/pbixview](https://github.com/hikashop-nicolas/pbixview) and an offline Power BI report viewer for 64-bit Windows.** It opens PBIX files locally without Power BI Desktop, Node.js, a server, or a permanent internet connection.

The idea behind PBIX Local came from strict corporate restrictions on downloading and installing software. A viewer was needed that requires no installation and can save an interactive report as a **local standalone HTML file** — a single file that works without a server or additional components.

![Version 3.0.0-offline](https://img.shields.io/badge/version-3.0.0--offline-d9df45)
![Windows x64](https://img.shields.io/badge/platform-Windows%20x64-102c2c)
![MIT license](https://img.shields.io/badge/license-MIT-52796f)

<!-- en-release -->
**3.0.0** opens reports in separate tabs with independent filters and Excel workbooks. Collect tables from multiple pages, search and print offline HTML Light reports, or share only selected rows and columns in a static HTML snapshot. **Interactive HTML Light contains the complete source file.**

We compared 175 pages from 33 reports against saved Power BI Desktop references and checked 83 pairs of XLSX exports. In 2,571 measure checks, 2,531 values agreed within tolerance or represented equivalent dates. Both engines reported errors in 31 cases. The nine numerical differences involved subtraction of similar values and random numbers. Fonts, maps, forecasts and custom visuals can differ.

[Earlier comparison with Power BI Desktop (2.0.0, 70 pages)](docs/validation-2.0.0.md) · [Export guide](docs/export-modes.md).
<!-- end -->

### Features

- [Report tabs, favorites, history, themes, compatibility and Windows settings](docs/workspace.md#reports-and-settings).
- Filters, slicers, and cross-filtering between connected visuals.
- Report pages, drill-down, bookmarks, and tooltips.
- Data, measures, and DAX formula viewing.
- Export standard tables (`table` and `tableEx`) to XLSX with active filters applied. Large results may exceed query or memory limits.
- Save an interactive report as a single standalone HTML file.
- Switch between English and Russian without losing the current page, filters, zoom or active tab.
- Open a PBIP project folder or ZIP. The viewer follows the project’s report and model references.

### Screenshots (2.0.1)

#### Main window

![PBIX Local main window](docs/screenshots/01-main.png)

#### Sample report

![Harbor Bakery report in PBIX Local](docs/screenshots/02-report.png)

[Try this report with the included Harbor Bakery example](examples/Harbor%20Bakery).

#### English interface

![PBIX Local English interface](docs/screenshots/03-english.png)

### Quick start

1. Open the [3.0.0-offline release](https://github.com/Tikey121/PBIX-Local/releases/tag/v3.0.0-offline).
2. Download `PBIX-Local-3.0.0-Offline.zip` and extract it. If you do not need the full package, download only `PBIX-Local-3.0.0-portable.exe`.
3. Run `PBIX-Local-3.0.0-portable.exe`.
4. Click **Open file** or drag a PBIX file into the application window.

For PBIP, choose **Open PBIP folder** or drop a single project folder onto the welcome screen. A `.pbip` file only points to the project resources. Include the `.Report` and local `.SemanticModel` directories, or open a ZIP with the same structure. Try the [Harbor Bakery example](examples/Harbor%20Bakery).

No installation is required. **The official EXE uses a self-signed Authenticode certificate** for Tikey121 - PBIX Local with a DigiCert timestamp. Windows does not automatically trust this certificate. [SmartScreen](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation) may still warn. Check the file before running it. Do not add the certificate to your trusted roots.

#### SHA-256 verification

In PowerShell, run the following command in the folder containing the downloaded files:

```powershell
Get-FileHash .\PBIX-Local-3.0.0-portable.exe -Algorithm SHA256
```

Compare the result with [SHA256SUMS.txt](SHA256SUMS.txt). For a signed check, place both release assets `SHA256SUMS.txt` and `SHA256SUMS.txt.p7s` next to the downloaded EXE or ZIP. The checksum inside the ZIP covers only the EXE. Obtain [verify-release.ps1](scripts/verify-release.ps1) independently from this repository, check its pinned certificate fingerprint against a trusted copy and run the applicable command in that folder.

```powershell
./verify-release.ps1 -Path ./PBIX-Local-3.0.0-portable.exe
./verify-release.ps1 -Path ./PBIX-Local-3.0.0-Offline.zip
```

Look for `ProjectSignature` with value `Verified`. The verifier checks the detached CMS signature and the file hash offline. It does not launch the EXE or change Windows trust settings.

### Export

See the [export guide with screenshots](docs/export-modes.md) for HTML Light and Excel.

#### Excel

Use **Excel · visible data only** above the report to preview fully visible cells and printed labels on the current page. Scroll to the relevant rows or focus a visual first. Each checked block goes to a separate sheet. Hidden rows, tooltip values, source metadata, original formulas and the full dataset are excluded. Review the preview before sharing. The existing Excel button on a table exports all filtered rows and includes the Filters sheet.

Use **Excel workbook** to combine tables and matrices from several pages. Select visuals, choose **Add**, then close the dialog to change pages or filters. **Save XLSX** includes saved snapshots and current selections, with one data sheet per visual and a shared Filters sheet. Review source details, filters, full-precision values and off-screen rows before sharing.

On a standard report table, click **Excel**. The XLSX file contains rows with the current slicers and cross-filters applied, supported number and date formats, supported conditional formatting colours, column widths, frozen headers, and an autofilter. The **Filters** worksheet contains report details and active conditions.

Excel export preserves dynamic cell formats and handles reserved or duplicate worksheet names. The viewer applies AND conditions across columns and lists each field separately. If it detects an unapplied table filter, such as a multi-column OR, it stops the export and explains why.

Matrix export includes expanded rows and calculated totals. Collapsed descendants are excluded.

#### HTML Light

Click **HTML Light** to save an offline, interactive report without the Data, Formulas and Queries tabs. Keep the current page, slicers and zoom or uncheck the option to open the original view. **Save with source file embeds the entire source file**, including data outside the current filters. Only send it to recipients who may see the complete report.

Use **Only selected data without the source…** to share a searchable, printable HTML snapshot. Check the rows and headings to include and uncheck any unwanted columns. Review totals before sharing. The interactive file also offers table search, local view preferences, PNG export and browser printing to PDF.

Choose **All** or **Clear** to remove a saved slicer selection. **Clear choices** clears the current page’s interactive selections while preserving report, page, visual and role restrictions. The PBIX file remains unchanged.

### Privacy and limitations

- Windows recent files and favorites store paths locally. Disable or clear history in Settings. Remove favorites separately.
- PBIX files are processed on the local device without being uploaded to the cloud.
- External report images, report links and reference data require your permission. The author link opens GitHub only when you select it.
- DirectQuery, live connection, and files encrypted with a sensitivity label cannot be opened locally.
- Full compatibility with every custom AppSource visual is not guaranteed.
- PBIX Local is an independent viewer, not a replacement for Power BI Desktop.

### Release files

| File | Purpose | Size |
| --- | --- | ---: |
| `PBIX-Local-3.0.0-Offline.zip` | EXE, quick instructions, licences, and checksum | 105.7 MB |
| `PBIX-Local-3.0.0-portable.exe` | Portable application only | 105.0 MB |

The release also provides `SHA256SUMS.txt` and its detached signature `SHA256SUMS.txt.p7s`. The ZIP contains no source code, PBIX files or test data.

### Licence

PBIX Local modifications are distributed under the [MIT licence](LICENSE), Copyright (c) 2026 Tikey121. The original [pbixview](https://github.com/hikashop-nicolas/pbixview) project is also distributed under the MIT licence; its licence is preserved in [licenses/pbixview-LICENSE.txt](licenses/pbixview-LICENSE.txt). Upstream attribution and third-party notices are available in [NOTICE](NOTICE) and the [licenses](licenses/) directory.

---

<a id="russian"></a>
## Русский

**PBIX Local — форк [hikashop-nicolas/pbixview](https://github.com/hikashop-nicolas/pbixview) и автономный просмотрщик отчётов Power BI для 64-разрядной Windows.** Открывает PBIX локально: без Power BI Desktop, Node.js, сервера и постоянного подключения к интернету.

Идея PBIX Local возникла в условиях жёстких корпоративных ограничений на скачивание и установку программного обеспечения. Понадобился просмотрщик, который не требует установки и позволяет сохранить интерактивный отчёт в **локальный автономный HTML** — одним файлом, без сервера и дополнительных компонентов.

![Версия 3.0.0-offline](https://img.shields.io/badge/version-3.0.0--offline-d9df45)
![Windows x64](https://img.shields.io/badge/platform-Windows%20x64-102c2c)
![Лицензия MIT](https://img.shields.io/badge/license-MIT-52796f)

<!-- ru-release -->
**В версии 3.0.0** у каждой вкладки отчёта свои фильтры и книга Excel. Собирайте таблицы с нескольких страниц, ищите и печатайте данные в автономном HTML Light. Для передачи отдельных строк и столбцов сохраните статический снимок без исходника. **Интерактивный HTML Light включает весь исходный файл.**

Сверили 175 страниц из 33 отчётов с сохранёнными эталонами Power BI Desktop и проверили 83 пары выгрузок XLSX. Из 2 571 проверки мер совпало 2 531 значение с учётом погрешности и эквивалентных дат. В 31 случае оба движка вернули ошибку. Девять числовых расхождений связаны с вычитанием близких чисел и случайными значениями. Возможны отличия в шрифтах, картах, прогнозах и сторонних визуалах.

[Архивная сверка с Power BI Desktop (2.0.0, 70 страниц)](docs/validation-2.0.0.md) · [Инструкция по экспорту](docs/export-modes.md).
<!-- end -->

### Возможности

- [Вкладки отчётов, избранное, история, темы, совместимость и настройки Windows](docs/workspace.md).
- Фильтры, срезы и перекрёстная фильтрация связанных визуалов.
- Страницы отчёта, детализация, закладки и всплывающие подсказки.
- Просмотр данных, мер и формул DAX.
- Экспорт обычных таблиц (`table` и `tableEx`) в XLSX с учётом активных фильтров. Размер выгрузки зависит от ограничений запроса и доступной памяти.
- Сохранение интерактивного отчёта одним автономным HTML-файлом.
- Переключение RU/EN с сохранением текущей страницы, фильтров, масштаба и активной вкладки.
- Открытие папки проекта PBIP или ZIP с учётом ссылок на отчёт и модель.

### Скриншоты (2.0.1)

#### Главный экран

![Главный экран PBIX Local](docs/screenshots/01-main.png)

#### Пример открытого отчёта

![Демонстрационный отчёт Harbor Bakery в PBIX Local](docs/screenshots/02-report.png)

[Открыть пример Harbor Bakery из репозитория](examples/Harbor%20Bakery).

#### Английский интерфейс

![PBIX Local на английском языке](docs/screenshots/03-english.png)

### Быстрый запуск

1. Откройте [релиз 3.0.0-offline](https://github.com/Tikey121/PBIX-Local/releases/tag/v3.0.0-offline).
2. Скачайте `PBIX-Local-3.0.0-Offline.zip` и распакуйте его. Если архив не нужен, скачайте только `PBIX-Local-3.0.0-portable.exe`.
3. Запустите `PBIX-Local-3.0.0-portable.exe`.
4. Нажмите **«Открыть файл»** или перетащите PBIX в окно программы.

Для PBIP нажмите **«Открыть папку PBIP»** или перетащите папку одного проекта на стартовый экран. Файл `.pbip` содержит только ссылки. Выберите папку с каталогами `.Report` и локальной модели `.SemanticModel` либо откройте ZIP с той же структурой. Для проверки подойдёт [пример Harbor Bakery](examples/Harbor%20Bakery).

Установка не требуется. **EXE подписан самоподписанным сертификатом проекта** Tikey121 - PBIX Local с меткой времени DigiCert. Windows не доверяет этому сертификату автоматически. [SmartScreen](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation) может показать предупреждение. Проверьте файл перед запуском. Не устанавливайте сертификат в доверенные корневые.

#### Проверка SHA-256

В PowerShell выполните в папке с загруженными файлами:

```powershell
Get-FileHash .\PBIX-Local-3.0.0-portable.exe -Algorithm SHA256
```

Сравните результат с файлом [SHA256SUMS.txt](SHA256SUMS.txt). Для проверки подписи проекта скачайте оба вложения `SHA256SUMS.txt` и `SHA256SUMS.txt.p7s` со страницы выпуска. [Инструкция для EXE и ZIP](docs/windows-release.md).

### Экспорт

[Сравнение режимов и инструкция со снимками экрана](docs/export-modes.md)

#### Excel

Для передачи части данных нажмите **«Excel · только видимые данные»** над отчётом. Прокрутите таблицу до нужных строк или разверните визуал, проверьте предпросмотр и отметьте нужные блоки. Выгружаются только целиком видимые значения и подписи текущего экрана. Каждый выбранный блок становится отдельным листом. Скрытые строки, исходные формулы, значения из подсказок и служебные листы не добавляются. Кнопка Excel на таблице по-прежнему выгружает все отфильтрованные строки с листом условий.

Чтобы собрать одну книгу с разных страниц, откройте **Книга Excel**, отметьте таблицы или матрицы и нажмите **Добавить**. Закройте окно, смените страницу или фильтры и повторите выбор. **Сохранить XLSX** выгружает добавленные листы вместе с текущими отметками и общим листом условий. Перед отправкой проверьте сведения об источнике, фильтры, точные значения и строки за пределами экрана.

На обычной таблице отчёта нажмите **Excel**. В XLSX сохраняются строки с учётом текущих срезов и перекрёстных фильтров, поддерживаемые форматы чисел и дат, цвета условного форматирования, ширина столбцов, закреплённые заголовки и автофильтр. Лист **«Фильтры»** содержит сведения об отчёте и активных условиях.

Экспорт сохраняет индивидуальные форматы ячеек и обрабатывает совпадающие и зарезервированные имена листов. Просмотрщик применяет условия AND по разным столбцам и перечисляет поля по отдельности. Если он обнаружит пропущенный фильтр таблицы, например OR между разными столбцами, то остановит экспорт и объяснит причину.

В Excel попадают раскрытые строки матрицы и вычисленные итоги. Свёрнутые дочерние строки исключаются.

#### HTML Light

Нажмите **HTML Light**, чтобы сохранить автономный интерактивный отчёт без вкладок «Данные», «Формулы» и «Запросы». По умолчанию сохраняются текущая страница, срезы и масштаб. Снимите флажок, чтобы открывать исходный вид отчёта. **Кнопка «Сохранить с исходником» включает весь исходный файл**, включая данные вне текущего выбора. Передавайте его только тем, кому разрешён доступ ко всему отчёту.

Для снимка с поиском и печатью выберите **Только выбранные данные без исходника…**. Отметьте строки и заголовки, снимите флажки с лишних столбцов. Перед передачей проверьте итоги. В полном интерактивном файле доступны поиск по таблицам, сохранение вида в браузере, экспорт в PNG и печать в PDF.

Выберите **«Все»** в списке или **«Очистить»** на срезе. **«Сбросить выбор»** снимает интерактивные выделения и доступные срезы страницы. Ограничения отчёта, страницы, визуала и роли сохраняются. Исходный PBIX не меняется.

### Приватность и ограничения

- В Windows история и избранное сохраняют пути к файлам локально. Историю можно отключить или очистить в настройках. Избранное удаляется отдельно.
- PBIX обрабатывается на локальном устройстве, без загрузки в облако.
- Для внешних изображений, ссылок внутри отчёта и справочных данных требуется отдельное разрешение. Профиль автора открывается только по нажатию.
- DirectQuery, live connection и файлы, зашифрованные sensitivity label, локально не открываются.
- Полная совместимость со всеми пользовательскими визуалами AppSource не гарантируется.
- PBIX Local — независимый просмотрщик, а не замена Power BI Desktop.

### Файлы релиза

| Файл | Назначение | Размер |
| --- | --- | ---: |
| `PBIX-Local-3.0.0-Offline.zip` | EXE, краткая инструкция, лицензии и контрольная сумма | 105,7 МБ |
| `PBIX-Local-3.0.0-portable.exe` | Только переносимое приложение | 105,0 МБ |

Также доступны список контрольных сумм `SHA256SUMS.txt` и его подпись `SHA256SUMS.txt.p7s`. Исходный код, PBIX-файлы и тестовые данные в ZIP не входят.

### Лицензия

Изменения PBIX Local распространяются под [MIT](LICENSE), Copyright (c) 2026 Tikey121. Исходный проект [pbixview](https://github.com/hikashop-nicolas/pbixview) также распространяется под MIT; его лицензия сохранена в [licenses/pbixview-LICENSE.txt](licenses/pbixview-LICENSE.txt). Атрибуция upstream и уведомления сторонних компонентов находятся в [NOTICE](NOTICE) и каталоге [licenses](licenses/).
