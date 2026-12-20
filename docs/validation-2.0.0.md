# Сверка PBIX Local 2.0.0 с Power BI Desktop

Проверены 15 разных PBIX, 70 открытых вкладок из 107 страниц и 792 видимых блока 56 типов. В программе и в автономном HTML Light на каждой из 70 вкладок среднее отклонение от исходного холста уменьшилось относительно 1.9.0. Идентификаторы всех видимых блоков совпали. Максимальное расхождение по положению и габаритам блока составило 1 CSS-пиксель.

## Как получены эталоны

Исходники открывались локально в **Microsoft Power BI Desktop 2.161.851.0** для Windows x64, интерфейс на русском языке. Для снимков использован штатный холст Desktop в WebView2. Анализировались отрисованные объекты, их стили, подписи и прямоугольники. Копии отчётов не публиковались в облаке. На страницах с уведомлением о входе панель уведомления была закрыта, чтобы она не перекрывала холст.

Для каждой вкладки зафиксированы SHA-256 исходника, идентификатор страницы, дата съёмки, размер холста и SHA-256 снимка. Ссылки в таблице ведут на конкретные коммиты источников. Размер и идентификатор Git каждого проверенного PBIX совпали с опубликованными файлами. Скрытые вкладки и страницы подсказок исключены. Прежняя проверка версии 1.9.0 сравнивала 860 блоков на основе собственного чтения макета. При прямой сверке с Desktop у 59 объектов в Regional Sales и 9 в COVID-19 US Tracking обнаружены скрытые родительские группы. Они убраны из начального представления и остаются доступны через предусмотренные автором закладки.

Программа открывала тот же PBIX. Её кнопкой экспорта сохранялся HTML Light. Полученный файл открывался с диска в изолированном Chrome без сети. Каждая версия проверялась при размере холста Desktop. Контрольное повторение с 1.9.0 использовало исходную сборку этой версии. Проверка относится к открытым страницам и выбранным действиям, а не ко всем возможным комбинациям срезов.

## Метрики

Среднее отклонение RGB — среднее абсолютных разностей красного, зелёного и синего каналов соответствующих пикселей на общей части двух снимков. Диапазон от 0 до 255, меньшее значение означает более близкий результат. При обобщении каждая страница имеет одинаковый вес. В таблице приведено сравнение с Desktop для программы до и после исправлений, а также для нового HTML Light.

| Отчёт и источник | Страниц | Блоков | Таблиц и матриц | RGB 1.9.0 | RGB 2.0.0 | RGB Light 2.0.0 |
|---|---:|---:|---:|---:|---:|---:|
| [2020SU11 Blog Demo - November](https://github.com/microsoft/powerbi-desktop-samples/blob/5b70f4219e748558394ecec59ba08c8fdd05e964/Monthly%20Desktop%20Blog%20Samples/2020/2020SU11%20Blog%20Demo%20-%20November.pbix) | 2 | 33 | 1 | 16,48 | 5,23 | 5,23 |
| [AdventureWorks Sales](https://github.com/microsoft/powerbi-desktop-samples/blob/5b70f4219e748558394ecec59ba08c8fdd05e964/AdventureWorks%20Sales%20Sample/AdventureWorks%20Sales.pbix) | 3 | 8 | 2 | 9,56 | 4,93 | 4,93 |
| [amazon sales](https://github.com/mfariscse/Amazon-Sales-Report/blob/66b9e053df7aff3470559a417deb3c19807df409/amazon%20sales.pbix) | 4 | 39 | 2 | 19,47 | 8,99 | 8,99 |
| [Competitive Marketing Analysis](https://github.com/microsoft/powerbi-desktop-samples/blob/5b70f4219e748558394ecec59ba08c8fdd05e964/powerbi-service-samples/Competitive%20Marketing%20Analysis.pbix) | 3 | 40 | 0 | 24,26 | 8,57 | 8,57 |
| [Corporate Spend](https://github.com/microsoft/powerbi-desktop-samples/blob/5b70f4219e748558394ecec59ba08c8fdd05e964/new-power-bi-service-samples/Corporate%20Spend.pbix) | 2 | 28 | 1 | 14,28 | 6,15 | 6,15 |
| [COVID Bakeoff](https://github.com/microsoft/powerbi-desktop-samples/blob/5b70f4219e748558394ecec59ba08c8fdd05e964/Sample%20Reports/COVID%20Bakeoff.pbix) | 8 | 70 | 3 | 20,28 | 4,24 | 4,24 |
| [COVID-19 US Tracking Sample](https://github.com/microsoft/powerbi-desktop-samples/blob/5b70f4219e748558394ecec59ba08c8fdd05e964/Sample%20Reports/COVID-19%20US%20Tracking%20Sample.pbix) | 1 | 19 | 1 | 17,83 | 6,54 | 6,54 |
| [Employee Hiring and History](https://github.com/microsoft/powerbi-desktop-samples/blob/5b70f4219e748558394ecec59ba08c8fdd05e964/powerbi-service-samples/Employee%20Hiring%20and%20History.pbix) | 3 | 32 | 3 | 15,91 | 6,59 | 6,59 |
| [Life expectancy v202009](https://github.com/microsoft/powerbi-desktop-samples/blob/5b70f4219e748558394ecec59ba08c8fdd05e964/Sample%20Reports/Life%20expectancy%20v202009.pbix) | 6 | 73 | 1 | 15,61 | 8,49 | 8,49 |
| [Power BI Visuals](https://github.com/microsoft/powerbi-desktop-samples/blob/5b70f4219e748558394ecec59ba08c8fdd05e964/Power%20BI%20Visuals%20report/Power%20BI%20Visuals.pbix) | 22 | 270 | 10 | 17,69 | 5,20 | 5,20 |
| [Regional Sales Sample](https://github.com/microsoft/powerbi-desktop-samples/blob/5b70f4219e748558394ecec59ba08c8fdd05e964/powerbi-service-samples/Regional%20Sales%20Sample.pbix) | 1 | 33 | 2 | 12,64 | 1,42 | 1,42 |
| [Revenue Opportunities](https://github.com/microsoft/powerbi-desktop-samples/blob/5b70f4219e748558394ecec59ba08c8fdd05e964/Sample%20Reports/Revenue%20Opportunities.pbix) | 2 | 19 | 1 | 36,74 | 8,06 | 8,06 |
| [Sales & Returns Sample v201912](https://github.com/microsoft/powerbi-desktop-samples/blob/5b70f4219e748558394ecec59ba08c8fdd05e964/Sample%20Reports/Sales%20%26%20Returns%20Sample%20v201912.pbix) | 6 | 82 | 3 | 22,84 | 9,92 | 9,92 |
| [Store Sales](https://github.com/microsoft/powerbi-desktop-samples/blob/5b70f4219e748558394ecec59ba08c8fdd05e964/powerbi-service-samples/Store%20Sales.pbix) | 3 | 29 | 1 | 19,90 | 7,04 | 7,04 |
| [Supply Chain Sample](https://github.com/microsoft/powerbi-desktop-samples/blob/5b70f4219e748558394ecec59ba08c8fdd05e964/Sample%20Reports/Supply%20Chain%20Sample.pbix) | 4 | 17 | 1 | 15,91 | 9,45 | 9,45 |
| **Вся подборка** | **70** | **792** | **32** | **18,54** | **6,58** | **6,58** |

Доля пикселей с отличием более 24 хотя бы в одном цветовом канале для программы снизилась с 16,44% до 6,33%. Для HTML Light она снизилась с 16,44% до 6,33%. На метрику влияют сглаживание, всплывающие подсказки, отдельные элементы управления, положение полос прокрутки и доступность сетевых данных. Она не является долей правильных данных. Даже при одинаковых размерах и совпадении текста изображения не обязаны совпадать по пикселям.

<details>
<summary>Показатели всех 70 вкладок</summary>

Для каждой строки указаны число видимых блоков, среднее абсолютное отклонение RGB от Desktop и процент пикселей с разницей свыше 24 единиц хотя бы в одном канале для HTML Light 2.0.0.

| № | Отчёт | Вкладка | Блоков | RGB 1.9.0 | RGB 2.0.0 | RGB Light 2.0.0 | Доля в Light |
|---:|---|---|---:|---:|---:|---:|---:|
| 1 | 2020SU11 Blog Demo - November | Introduction | 19 | 13,22 | 2,00 | 2,00 | 2,28% |
| 2 | 2020SU11 Blog Demo - November | Sales Summary | 14 | 19,73 | 8,45 | 8,45 | 8,01% |
| 3 | AdventureWorks Sales | Page 1 | 6 | 17,69 | 10,53 | 10,53 | 9,96% |
| 4 | AdventureWorks Sales | Page 2 | 1 | 8,64 | 2,23 | 2,23 | 2,71% |
| 5 | AdventureWorks Sales | Page 3 | 1 | 2,34 | 2,02 | 2,02 | 2,04% |
| 6 | amazon sales | Main Page | 8 | 11,70 | 0,45 | 0,45 | 0,40% |
| 7 | amazon sales | Summary | 15 | 21,17 | 11,43 | 11,43 | 9,71% |
| 8 | amazon sales | Detailed Analysis | 8 | 20,49 | 14,83 | 14,83 | 13,99% |
| 9 | amazon sales | Customer Feedback | 8 | 24,55 | 9,27 | 9,27 | 10,99% |
| 10 | Competitive Marketing Analysis | Executive Overview | 15 | 25,43 | 6,83 | 6,83 | 6,66% |
| 11 | Competitive Marketing Analysis | Top 10 Regions | 14 | 29,76 | 7,83 | 7,83 | 4,38% |
| 12 | Competitive Marketing Analysis | Return on Investment | 11 | 17,60 | 11,04 | 11,04 | 9,80% |
| 13 | Corporate Spend | IT Spend Trend | 11 | 11,76 | 6,46 | 6,46 | 4,75% |
| 14 | Corporate Spend | Plan Variance Analysis | 17 | 16,81 | 5,84 | 5,83 | 5,18% |
| 15 | COVID Bakeoff | Global Vaccinations | 8 | 24,34 | 12,86 | 12,86 | 17,35% |
| 16 | COVID Bakeoff | Cases/Vaccines animation | 8 | 11,07 | 3,84 | 3,84 | 4,30% |
| 17 | COVID Bakeoff | US Vaccinations | 12 | 19,52 | 6,49 | 6,49 | 7,65% |
| 18 | COVID Bakeoff | Vaccinations analysis (start) | 12 | 35,93 | 1,16 | 1,16 | 1,61% |
| 19 | COVID Bakeoff | Vaccinations analysis (Finished) | 14 | 52,41 | 4,61 | 4,61 | 4,46% |
| 20 | COVID Bakeoff | Case rate influencers | 7 | 8,59 | 0,89 | 0,89 | 1,16% |
| 21 | COVID Bakeoff | Variance analysis | 8 | 8,42 | 2,39 | 2,39 | 3,16% |
| 22 | COVID Bakeoff | Page 1 | 1 | 1,94 | 1,71 | 1,71 | 1,78% |
| 23 | COVID-19 US Tracking Sample | Main | 19 | 17,83 | 6,54 | 6,54 | 7,91% |
| 24 | Employee Hiring and History | New Hires | 12 | 12,92 | 3,81 | 3,81 | 3,88% |
| 25 | Employee Hiring and History | Actives and Separations | 9 | 18,89 | 9,65 | 9,65 | 6,78% |
| 26 | Employee Hiring and History | Bad Hires | 11 | 15,92 | 6,29 | 6,29 | 5,47% |
| 27 | Life expectancy v202009 | Life Expectancy | 14 | 26,04 | 15,68 | 15,68 | 16,45% |
| 28 | Life expectancy v202009 | Child Mortality | 15 | 12,25 | 6,65 | 6,65 | 5,89% |
| 29 | Life expectancy v202009 | Key Drivers | 15 | 16,68 | 10,02 | 10,02 | 11,27% |
| 30 | Life expectancy v202009 | Root Causes | 9 | 22,13 | 15,27 | 15,27 | 9,41% |
| 31 | Life expectancy v202009 | GDP Analysis | 11 | 8,55 | 3,09 | 3,09 | 3,76% |
| 32 | Life expectancy v202009 | Resources | 9 | 8,03 | 0,23 | 0,23 | 0,22% |
| 33 | Power BI Visuals | Bars | 11 | 15,50 | 3,19 | 3,19 | 3,51% |
| 34 | Power BI Visuals | Columns | 11 | 15,95 | 5,79 | 5,79 | 5,59% |
| 35 | Power BI Visuals | Lines | 11 | 12,26 | 6,29 | 6,29 | 5,85% |
| 36 | Power BI Visuals | Area | 11 | 15,19 | 7,06 | 7,06 | 8,79% |
| 37 | Power BI Visuals | Combo | 11 | 19,83 | 9,20 | 9,20 | 9,21% |
| 38 | Power BI Visuals | Ribbon & Waterfall | 10 | 21,08 | 6,82 | 6,82 | 8,39% |
| 39 | Power BI Visuals | Part-to-whole | 10 | 28,80 | 1,21 | 1,21 | 1,38% |
| 40 | Power BI Visuals | Scatter | 8 | 14,20 | 2,60 | 2,60 | 3,04% |
| 41 | Power BI Visuals | Gantt | 6 | 14,06 | 8,24 | 8,24 | 6,98% |
| 42 | Power BI Visuals | Table & Matrix | 10 | 20,95 | 3,83 | 3,83 | 4,67% |
| 43 | Power BI Visuals | Maps | 12 | 15,66 | 3,39 | 3,39 | 5,11% |
| 44 | Power BI Visuals | Cards or callouts | 11 | 17,43 | 6,04 | 6,04 | 5,09% |
| 45 | Power BI Visuals | AI-powered | 9 | 15,87 | 8,19 | 8,19 | 11,73% |
| 46 | Power BI Visuals | Filtering | 36 | 21,20 | 4,76 | 4,76 | 4,25% |
| 47 | Power BI Visuals | Other | 23 | 16,95 | 0,30 | 0,31 | 0,37% |
| 48 | Power BI Visuals | Custom | 9 | 20,57 | 7,40 | 7,40 | 5,96% |
| 49 | Power BI Visuals | Conditional formatting | 13 | 21,06 | 6,48 | 6,48 | 7,44% |
| 50 | Power BI Visuals | Tooltips | 13 | 14,65 | 7,72 | 7,72 | 7,05% |
| 51 | Power BI Visuals | Analytics | 12 | 11,07 | 4,97 | 4,97 | 6,86% |
| 52 | Power BI Visuals | Visual calcs | 10 | 19,80 | 0,22 | 0,22 | 0,23% |
| 53 | Power BI Visuals | Report 1 | 10 | 19,38 | 4,95 | 4,95 | 5,57% |
| 54 | Power BI Visuals | Report 2 | 13 | 17,68 | 5,84 | 5,84 | 6,49% |
| 55 | Regional Sales Sample | Sales Overview | 33 | 12,64 | 1,42 | 1,42 | 1,79% |
| 56 | Revenue Opportunities | Opportunity Overview | 16 | 45,95 | 9,50 | 9,50 | 8,03% |
| 57 | Revenue Opportunities | Detail | 3 | 27,52 | 6,62 | 6,62 | 5,31% |
| 58 | Sales & Returns Sample v201912 | Legal | 2 | 17,83 | 0,57 | 0,57 | 0,91% |
| 59 | Sales & Returns Sample v201912 | Intro | 7 | 29,05 | 6,09 | 6,09 | 4,62% |
| 60 | Sales & Returns Sample v201912 | Net Sales | 19 | 20,16 | 8,86 | 8,86 | 10,59% |
| 61 | Sales & Returns Sample v201912 | Returns | 19 | 16,03 | 8,01 | 8,01 | 8,15% |
| 62 | Sales & Returns Sample v201912 | Return Rate | 19 | 22,14 | 12,20 | 12,20 | 10,01% |
| 63 | Sales & Returns Sample v201912 | Market Basket Analysis | 16 | 31,83 | 23,80 | 23,80 | 19,19% |
| 64 | Store Sales | Store Sales Overview | 9 | 17,24 | 7,28 | 7,28 | 4,00% |
| 65 | Store Sales | District Monthly Sales | 5 | 22,31 | 9,93 | 9,93 | 9,05% |
| 66 | Store Sales | New Stores | 15 | 20,14 | 3,91 | 3,91 | 3,34% |
| 67 | Supply Chain Sample | Risk Analytics | 4 | 16,68 | 9,38 | 9,38 | 5,10% |
| 68 | Supply Chain Sample | Exploratory Analysis | 5 | 11,59 | 4,53 | 4,53 | 3,01% |
| 69 | Supply Chain Sample | Ask Questions | 4 | 13,50 | 10,32 | 10,32 | 10,61% |
| 70 | Supply Chain Sample | Supply Chain Analytics | 4 | 21,85 | 13,56 | 13,56 | 12,19% |

</details>

## Что проверено дополнительно

- **13 обычных таблиц и 19 матриц.** В области прокрутки Desktop совпали все 2 158 позиций, включая пустые. В полном измеренном наборе из 2 312 позиций совпали 2 308. Четыре пустых места за пределами видимого окна в Store Sales в программе уже заполнены. Совпали 1 496 чисел, 167 заголовков и 1 519 непрозрачных заливок с допуском 2 единицы на цветовой канал. Для кнопки Excel проверены 54 комбинации ширины и режима фокуса. У заголовка Qualified Pipeline на странице Sales Overview сохраняется то же сокращение с многоточием, что и в Desktop. Из-за кнопки Excel, отступов и округлений не все внутренние координаты совпадают.
- **32 пары книг XLSX.** В программе и HTML Light выгрузки скачаны нажатием кнопок. Для всех 32 пар сверены XML первого листа и стили. Из 1 496 чисел с экрана проверены 1 473 с учётом округления. Остальные 23 являются итогами обычных таблиц, которые не дублируются в выгрузке строк. Отдельно проверены обе выгрузки альтернативного табличного представления Zebra.
- **35 выгрузок из файлов, созданных переносимым EXE.** Отдельно открыты с диска в браузере без сети все 15 автономных HTML Light. Кнопками сохранены 33 книги, включая представление Zebra BI. После изменения фильтров в самом HTML Light выгружены ещё две книги по Amazon Sales и Supply Chain. Для всех 35 книг повторно совпали XML листа данных и стили контрольных выгрузок. Автофильтр, закреплённая строка и описание фильтра France проверены в книге на 1 963 строки.
- **Amazon Sales.** Для Customer Feedback сверены 6 755 ячеек с исходной моделью, а также 375 строк по пяти полям после выбора Computers&Accessories. Самый длинный отзыв содержит 18 547 единиц UTF-16. В 165 строках достигнут предел высоты 409 пунктов, текст сохранился. В Supply Chain проверены 52 268 строк, после фильтра France — 1 963.
- **132 диаграммы.** Среди 2 380 фрагментов подписей SVG Desktop нашлись 2 233 совпадения в соответствующих блоках. Сопоставлялись текст и число повторений после нормализации пробелов. В 14 сравнимых точечных диаграммах и водопадах совпало количество маркеров и столбцов, всего 1 622. Совпало 1 621 значение при сравнении распределений цветов внутри блоков. На другой точечной диаграмме Desktop показал ошибку.
- **Круговые, кольцевые диаграммы, воронки и карты дерева.** Проверено 18 визуалов, 305 заливок совпали. Максимальное отклонение координат фигур составило 2,45 пикселя.
- **Вложенные карты фигур.** На 11 картах отрисовано 625 фигур, столько же в Desktop. У 517 совпали цвета. Три примера в Power BI Visuals используют RANDBETWEEN при подготовке таблиц, Desktop может пересчитывать их. Просмотрщик использует сохранённые значения.
- **Интерактивность.** Проверены фон в режиме Fit, положение текста и значков на кнопках с пустой строкой вычисляемого заголовка, сброс и синхронизация срезов, ручной путь дерева Corporate Spend, временные шкалы, прокрутка, смена языка, детализация и сортировка матриц, интерактивный слой под изображением на Visual calcs, перенос состояния в Light и открытие без сети.

## Где различия сохраняются

Карты Bing и ArcGIS в проверяемой конфигурации Desktop не отображались, Azure Maps и Copilot запрашивали вход. В этих областях просмотрщик использует локальные варианты. Набор кластеров в одном визуале AI-powered не воспроизведён. Анализ факторов, сегментов, текстовых описаний, поиск по вопросам и прогнозы используют локальные алгоритмы. Численные оценки и подписи могут отличаться. [Описание анализа факторов Microsoft](https://learn.microsoft.com/en-us/power-bi/visuals/power-bi-visualization-influencers) объясняет роль группировки и выборки.

В пяти пользовательских блоках адреса картинок внешние. Для проверки без сети обращения к внешним сайтам в PBIX Local блокировались. Отдельно проверен добровольный перенос разрешённых изображений в Light с тестовыми ответами вместо реальных сайтов. Для повреждённого пакета Zebra BI Tables используется явно обозначенная таблица с полосами. Возможны отличия раскладки WordCloud, шрифтов, легенд, обрезки подписей и высоты строк.

## Повторение проверок

В расширенном прогоне прошли 140 тестов в 23 файлах. Три необязательных теста пропущены из-за отсутствия отдельных образцов предыдущих лет и их CSV. Переносимый EXE прошёл проверки в обычном и автономном режимах.

После сборки укажите каталоги исходников, эталонов и локальных результатов. Скрипты не скачивают PBIX. Для тестов из исходников требуется командная строка в корне проекта, Windows с Chrome и собранная рабочая версия в `app/dist`. Для каждого отчёта нужен подкаталог эталонов с именем файла без расширения, содержащий пары `<индекс>.png` и `<индекс>.json` от Desktop. Проверка отклоняет несовпадение SHA-256, идентификатора вкладки и набора блоков. Для измерения RGB используются Python 3.11+, NumPy и Pillow. Флаг `--strict` проверяет также наличие каждого блока, равенство размеров снимков и отклонение границ до одного пикселя с учётом округления. Эталоны, профили, сами отчёты, HTML и XLSX в Git не публикуются.

```powershell
$src = (Resolve-Path ./samples).Path
$desktop = (Resolve-Path ./reference/desktop).Path
$out = "$PWD/app/test-output/desktop"
$files = (Get-ChildItem $src -Filter '*.pbix').FullName
node app/scripts/compare-desktop.mjs $desktop "$out/render" $files
python app/scripts/measure-desktop.py $desktop "$out/render" --strict --expect-pages 70
node app/scripts/verify-axes.mjs $src $desktop "$out/axes"
node app/scripts/verify-parts.mjs $desktop "$out/parts" $files
node app/scripts/verify-desktop-controls.mjs $src $desktop "$out/controls"
node app/scripts/verify-table-controls.mjs $src
node app/scripts/verify-amazon.mjs "$src/amazon sales.pbix"
node app/scripts/verify-pictures.mjs "$src/Sales & Returns Sample v201912.pbix"
$env:PBIX_QA_DIR = "$out/downloads"
$env:PBIX_LAYOUT_ONLY = "1"
$env:PBIX_CHECK_BOOKS = "1"
node app/scripts/compare-layout.mjs $files
Remove-Item Env:PBIX_QA_DIR, Env:PBIX_LAYOUT_ONLY, Env:PBIX_CHECK_BOOKS
```

**HTML Light содержит весь исходный файл.** Для передачи только части данных используйте проверенный Excel. [Подробная инструкция](export-modes.md).
