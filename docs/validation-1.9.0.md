# Проверка PBIX Local 1.9.0

В выборке 15 разных отчётов, 107 страниц в исходниках, 70 открытых вкладок и 860 блоков 56 типов. Набор включает крупные модели и специализированные демонстрации визуалов. Ссылки ведут к исходникам авторов. Файлы отчётов, снимки и выгрузки в репозиторий не включены.

| Отчёт | Проверено / всего страниц | Блоки | XLSX из Light |
|---|---:|---:|---:|
| [2020SU11 Blog Demo - November](https://github.com/microsoft/powerbi-desktop-samples/blob/main/Monthly%20Desktop%20Blog%20Samples/2020/2020SU11%20Blog%20Demo%20-%20November.pbix) | 2 / 5 | 33 | 1 |
| [AdventureWorks Sales](https://github.com/microsoft/powerbi-desktop-samples/blob/main/AdventureWorks%20Sales%20Sample/AdventureWorks%20Sales.pbix) | 3 / 3 | 8 | 2 |
| [amazon sales](https://github.com/mfariscse/Amazon-Sales-Report/blob/main/amazon%20sales.pbix) | 4 / 4 | 39 | 2 |
| [Competitive Marketing Analysis](https://github.com/microsoft/powerbi-desktop-samples/blob/main/powerbi-service-samples/Competitive%20Marketing%20Analysis.pbix) | 3 / 5 | 40 | 0 |
| [Corporate Spend](https://github.com/microsoft/powerbi-desktop-samples/blob/main/new-power-bi-service-samples/Corporate%20Spend.pbix) | 2 / 3 | 28 | 1 |
| [COVID Bakeoff](https://github.com/microsoft/powerbi-desktop-samples/blob/main/Sample%20Reports/COVID%20Bakeoff.pbix) | 8 / 9 | 70 | 3 |
| [COVID-19 US Tracking Sample](https://github.com/microsoft/powerbi-desktop-samples/blob/main/Sample%20Reports/COVID-19%20US%20Tracking%20Sample.pbix) | 1 / 2 | 28 | 1 |
| [Employee Hiring and History](https://github.com/microsoft/powerbi-desktop-samples/blob/main/powerbi-service-samples/Employee%20Hiring%20and%20History.pbix) | 3 / 4 | 32 | 3 |
| [Life expectancy v202009](https://github.com/microsoft/powerbi-desktop-samples/blob/main/Sample%20Reports/Life%20expectancy%20v202009.pbix) | 6 / 8 | 73 | 1 |
| [Power BI Visuals](https://github.com/microsoft/powerbi-desktop-samples/blob/main/Power%20BI%20Visuals%20report/Power%20BI%20Visuals.pbix) | 22 / 23 | 270 | 11 |
| [Regional Sales Sample](https://github.com/microsoft/powerbi-desktop-samples/blob/main/powerbi-service-samples/Regional%20Sales%20Sample.pbix) | 1 / 11 | 92 | 2 |
| [Revenue Opportunities](https://github.com/microsoft/powerbi-desktop-samples/blob/main/Sample%20Reports/Revenue%20Opportunities.pbix) | 2 / 3 | 19 | 1 |
| [Sales & Returns Sample v201912](https://github.com/microsoft/powerbi-desktop-samples/blob/main/Sample%20Reports/Sales%20%26%20Returns%20Sample%20v201912.pbix) | 6 / 18 | 82 | 3 |
| [Store Sales](https://github.com/microsoft/powerbi-desktop-samples/blob/main/powerbi-service-samples/Store%20Sales.pbix) | 3 / 5 | 29 | 1 |
| [Supply Chain Sample](https://github.com/microsoft/powerbi-desktop-samples/blob/main/Sample%20Reports/Supply%20Chain%20Sample.pbix) | 4 / 4 | 17 | 1 |

## Как проверяли

Для каждой видимой вкладки в изолированном Chrome открывали производственную сборку и экспортированный файл HTML Light с диска без сети. При одинаковом размере области отчёта сверяли позиции и размеры с координатами PBIX, включая вложенные группы. Текст основной области и границы блоков совпали между приложением и Light. Максимальное отклонение от координат PBIX составило 0,51 CSS-пикселя при допуске в один пиксель. Вкладки подсказок и скрытые страницы в число проверенных не входят.

Снимки дополнительно сравнивались по пикселям. Различия найдены в 68 парах из 70. У двух пар высоты снимков различались на один пиксель. Различия в сглаживании, прокрутке, округлении границ и отрисовке расширений остаются. Проверка текста не охватывает содержимое сторонних iframe. Сравнение с Power BI Desktop для всех 70 страниц не выполнялось. Для Corporate Spend есть отдельный ориентир по дереву и 11 числам. В текущем прогоне совпали значения 6,78%, 4,48%, 0,25% и 3,65% на Plan Variance Analysis, а также 30,90%, 11,37% и 5,39% на Bad Hires. Ориентиры взяты из [предыдущей сверки с Power BI Desktop](layout-validation.md).

На открытых вкладках скачаны книги со всех 13 стандартных таблиц, 19 матриц и одной замещающей таблицы. Проверены целостность ZIP, чтение ExcelJS, размеры, типы ячеек, отсутствие формул и ссылок в ячейках листа данных. Для выбранных отчётов проведены углублённые проверки.

- Amazon Sales. В Customer Feedback сверены все 1 351 строки по пяти полям с моделью, после выбора Computers&Accessories — 375 строк. Длина текста отзыва достигает 18 547 единиц UTF-16. В 165 строках достигнута высота 409 пунктов, содержимое сохранено. Длинные значения можно прочитать в строке формул. Синтетический тест на 2 500 строк дополнительно проверяет Unicode, переносы, стили и последние строки.
- Supply Chain. В XLSX выгружены 52 268 строк, хотя таблица на экране сокращена. Для France остаются 1 963 строки. Revenue Opportunities даёт 913 строк с датами. В AdventureWorks проверены раскрытие матрицы и итоги.
- Regional Sales. Динамический фильтр дат оставляет пустые матрицы. Книги содержат заголовки без вымышленных итогов. При выборе календаря из файла выгружаются 3 категории и 4 территории. Итог выручки равен 11 429 826 в обеих матрицах.
- Corporate Spend. После сброса региона дерево показывает Var Plan 14 240 290,13 и Infrastructure 24 323 962,68. Проверены прокрутка, добавление и удаление уровней, выбор ветки и её сохранение в Light.
- Power BI Visuals. Для диаграммы Ганта проверены 13 задач и 3 вехи. В матрице Visual calcs итог за два года равен 1 125 806. В D2 сохранена доля 264 674 / 1 125 806 с процентным форматом. У проверенного поля Revenue Opportunities числовое значение 57,50258754301626 с форматом 0 выводится как 58. В повреждённом пакете Zebra BI Tables используется обычная таблица с выгрузкой Excel.

## Ограничения

Проверка охватывает перечисленные образцы и выбранные взаимодействия. Внешние изображения в Sales & Returns не загружаются без сети. На Return Rate ползунок частично закрывает заголовок блока. Произвольные расширения, DAX, закладки, AI-анализ, карты, шрифты и подписи могут отличаться от Power BI. В дереве абсолютные MaxSplit и MinSplit пересчитываются при числе сочетаний полей и уровней до 32, выборка ограничена 2 000 категориями на поле. Для относительного режима и более крупных деревьев используется сохранённое поле. У диаграммы Ганта нет отдельного ползунка масштаба. Поле ввода без привязанной колонки не фильтрует данные.

**HTML Light содержит полный исходный файл.** Если адресату нужен только фрагмент отчёта, проверьте предварительный просмотр «Excel · только видимые данные» и передавайте соответствующую книгу.

## Повторение

После сборки из корня репозитория укажите в PowerShell папку с образцами и отдельный выходной каталог. Содержимое выходного каталога включает данные отчётов.

```powershell
$env:PBIX_QA_DIR = "$PWD/app/test-output/local-audit"
$env:PBIX_LAYOUT_ONLY = '1'
$env:PBIX_CHECK_BOOKS = '1'
node app/scripts/compare-layout.mjs (Get-ChildItem ./samples/*.pbix).FullName
```

Для сверки всех пяти полей Amazon Sales загрузите соответствующий файл по ссылке из таблицы. Запустите `node app/scripts/verify-amazon.mjs './samples/amazon sales.pbix'`. Скрипт сохранит книги, снимки и полный HTML Light в `app/test-output/amazon`.
