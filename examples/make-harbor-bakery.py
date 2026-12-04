# Writes Harbor Bakery/, a Power BI project whose tables are all DAX formulas (made-up figures).
import json, math, os, random, shutil, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, 'Harbor Bakery')
shutil.rmtree(ROOT, ignore_errors=True)
R, M = os.path.join(ROOT, 'Harbor Bakery.Report'), os.path.join(ROOT, 'Harbor Bakery.SemanticModel')
os.makedirs(os.path.join(R, 'StaticResources', 'RegisteredResources'))
os.makedirs(M)

stores = [(1, 'Quayside', 'Port Ellery', 1.25), (2, 'Hilltop', 'Port Ellery', 0.9), (3, 'Market Square', 'Brackwater', 1.1), (4, 'Station Road', 'Brackwater', 0.75)]
products = [(1, 'Sourdough loaf', 'Bread', 5.4), (2, 'Seeded rye', 'Bread', 4.8), (3, 'Baguette', 'Bread', 2.6),
            (4, 'Croissant', 'Pastry', 2.2), (5, 'Cinnamon bun', 'Pastry', 3.1), (6, 'Fruit tart', 'Pastry', 4.5),
            (7, 'Flat white', 'Drinks', 3.4), (8, 'Hot chocolate', 'Drinks', 3.6)]
popular = {1: 34, 2: 14, 3: 40, 4: 52, 5: 30, 6: 12, 7: 60, 8: 22}
random.seed(7)
rows = []
for y, m in [(2025, m) for m in range(1, 13)] + [(2026, m) for m in range(1, 7)]:
    season = 1 + 0.18 * math.cos((m - 12) / 12 * 2 * math.pi)
    growth = 1 + 0.012 * ((y - 2025) * 12 + m - 1)
    for sid, _, _, size in stores:
        for pid, _, cat, price in products:
            drink = 1 + (0.35 if pid == 8 and m in (11, 12, 1, 2) else 0) - (0.2 if pid == 8 and m in (6, 7, 8) else 0)
            units = round(popular[pid] * 30 * size * season * growth * drink * random.uniform(0.88, 1.12))
            p = price * (1.04 if y == 2026 else 1)
            rows.append((f'{y}-{m:02d}-01', sid, pid, units, round(units * p, 2)))

def dt(cols, data):
    def lit(v): return f'"{v}"' if isinstance(v, str) else repr(v)
    body = ',\n'.join('{' + ', '.join(lit(v) for v in r) + '}' for r in data)
    return f'DATATABLE({", ".join(f"{json.dumps(n)}, {t}" for n, t in cols)}, {{\n{body}\n}})'

def ctable(name, expr, cols, **kw):
    return {'name': name, 'columns': [{'name': n, 'dataType': t, 'type': 'calculatedTableColumn', 'sourceColumn': f'[{n}]', **x} for n, t, x in cols],
            'partitions': [{'name': name, 'source': {'type': 'calculated', 'expression': expr}}], **kw}

sales = ctable('Sales', dt([('Date', 'DATETIME'), ('StoreID', 'INTEGER'), ('ProductID', 'INTEGER'), ('Units', 'INTEGER'), ('Revenue', 'DOUBLE')], rows),
               [('Date', 'dateTime', {'isHidden': True}), ('StoreID', 'int64', {'isHidden': True}), ('ProductID', 'int64', {'isHidden': True}), ('Units', 'int64', {}), ('Revenue', 'double', {'formatString': '#,0.00'})],
               measures=[
                   {'name': 'Revenue', 'expression': 'SUM(Sales[Revenue])', 'formatString': '\\$#,0'},
                   {'name': 'Units sold', 'expression': 'SUM(Sales[Units])', 'formatString': '#,0'},
                   {'name': 'Average price', 'expression': 'DIVIDE([Revenue], [Units sold])', 'formatString': '\\$#,0.00'},
                   {'name': 'Revenue last year', 'expression': "CALCULATE([Revenue], SAMEPERIODLASTYEAR('Calendar'[Date]))", 'formatString': '\\$#,0'},
                   {'name': 'Growth on last year', 'expression': "VAR ly = [Revenue last year] VAR now = SUMX(VALUES('Calendar'[Month]), IF(NOT ISBLANK([Revenue last year]), [Revenue])) RETURN DIVIDE(now - ly, ly)", 'formatString': '0.0%;-0.0%;0.0%'},
               ])
store = ctable('Store', dt([('StoreID', 'INTEGER'), ('Store', 'STRING'), ('Town', 'STRING')], [s[:3] for s in stores]),
               [('StoreID', 'int64', {'isHidden': True}), ('Store', 'string', {}), ('Town', 'string', {})])
product = ctable('Product', dt([('ProductID', 'INTEGER'), ('Product', 'STRING'), ('Category', 'STRING')], [p[:3] for p in products]),
                 [('ProductID', 'int64', {'isHidden': True}), ('Product', 'string', {}), ('Category', 'string', {})])
cal = ctable('Calendar', 'ADDCOLUMNS(CALENDAR(DATE(2025, 1, 1), DATE(2026, 6, 30)), "Year", YEAR([Date]), "Month number", MONTH([Date]), "Month", FORMAT([Date], "mmm yy"))',
             [('Date', 'dateTime', {'formatString': 'yyyy-mm-dd'}), ('Year', 'int64', {'formatString': '0'}), ('Month number', 'int64', {'isHidden': True}), ('Month', 'string', {'sortByColumn': 'Date'})],
             dataCategory='Time')
model = {'name': 'Harbor Bakery', 'compatibilityLevel': 1567, 'model': {'culture': 'en-US', 'tables': [sales, store, product, cal], 'relationships': [
    {'name': 'r1', 'fromTable': 'Sales', 'fromColumn': 'StoreID', 'toTable': 'Store', 'toColumn': 'StoreID'},
    {'name': 'r2', 'fromTable': 'Sales', 'fromColumn': 'ProductID', 'toTable': 'Product', 'toColumn': 'ProductID'},
    {'name': 'r3', 'fromTable': 'Sales', 'fromColumn': 'Date', 'toTable': 'Calendar', 'toColumn': 'Date'}]}}
json.dump(model, open(os.path.join(M, 'model.bim'), 'w'), indent=1)
json.dump({'version': '4.0', 'settings': {}}, open(os.path.join(M, 'definition.pbism'), 'w'))

# Report
ALIAS = {'Sales': 's', 'Store': 't', 'Product': 'p', 'Calendar': 'c'}
def field(f):
    t, n = f.split('.', 1)
    kind = 'Measure' if t == 'Sales' and n in ('Revenue', 'Units sold', 'Average price', 'Revenue last year', 'Growth on last year') else 'Column'
    return {kind: {'Expression': {'SourceRef': {'Source': ALIAS[t]}}, 'Property': n}, 'Name': f}
def lit(v): return {'expr': {'Literal': {'Value': v}}}
def color(c): return {'solid': {'color': lit(f"'{c}'")}}
n = [0]
def visual(kind, x, y, w, h, roles=None, title=None, objects=None, order=None, vc=None):
    n[0] += 1
    roles = roles or {}
    fields = [f for fs in roles.values() for f in fs]
    used = sorted({f.split('.')[0] for f in fields})
    sv = {'visualType': kind, 'projections': {r: [{'queryRef': f, **({'active': True} if i == 0 and r in ('Category', 'Rows', 'Values') and kind != 'card' else {})} for i, f in enumerate(fs)] for r, fs in roles.items()},
          'prototypeQuery': {'Version': 2, 'From': [{'Name': ALIAS[t], 'Entity': t, 'Type': 0} for t in used], 'Select': [field(f) for f in dict.fromkeys(fields)]},
          'drillFilterOtherVisuals': True, 'objects': objects or {}, 'vcObjects': dict(vc or {})}
    if order:
        f, d = order
        sv['prototypeQuery']['OrderBy'] = [{'Direction': d, 'Expression': {k: v for k, v in field(f).items() if k != 'Name'}}]
    if title: sv['vcObjects']['title'] = [{'properties': {'show': lit('true'), 'text': lit(f"'{title}'")}}]
    if not fields: del sv['projections'], sv['prototypeQuery']
    cfg = {'name': f'v{n[0]:04d}', 'layouts': [{'id': 0, 'position': {'x': x, 'y': y, 'z': n[0] * 1000, 'width': w, 'height': h, 'tabOrder': n[0] * 1000}}], 'singleVisual': sv}
    return {'x': x, 'y': y, 'z': n[0] * 1000, 'width': w, 'height': h, 'config': json.dumps(cfg), 'filters': '[]'}

panel = {'background': [{'properties': {'show': lit('true'), 'color': color('#FFFFFF'), 'transparency': lit('0D')}}]}
def card(x, f, label):
    return visual('card', x, 96, 222, 104, {'Values': [f]}, objects={'labels': [{'properties': {'fontSize': lit('26D'), 'color': color('#5A3A22')}}], 'categoryLabels': [{'properties': {'show': lit('true')}}]}, vc=panel)
def title(text, sub):
    return visual('textbox', 24, 14, 760, 64, objects={'general': [{'properties': {'paragraphs': [{'textRuns': [
        {'value': text, 'textStyle': {'fontFamily': 'Segoe UI Semibold', 'fontSize': '22pt', 'color': '#5A3A22'}},
        {'value': '  ' + sub, 'textStyle': {'fontFamily': 'Segoe UI', 'fontSize': '12pt', 'color': '#8A6F5A'}}]}]}}]})

overview = [
    title('Harbor Bakery', 'Sales, January 2025 to June 2026'),
    visual('slicer', 1000, 14, 256, 70, {'Values': ['Calendar.Year']}, objects={'data': [{'properties': {'mode': lit("'Basic'")}}], 'general': [{'properties': {'orientation': lit('1D')}}]}, vc={'title': [{'properties': {'show': lit('false')}}]}),
    card(24, 'Sales.Revenue', 'Revenue'), card(262, 'Sales.Units sold', 'Units'), card(500, 'Sales.Average price', 'Average price'), card(738, 'Sales.Growth on last year', 'Growth'),
    visual('donutChart', 976, 96, 280, 290, {'Category': ['Product.Category'], 'Y': ['Sales.Revenue']}, 'Revenue by category', vc=panel),
    visual('lineClusteredColumnComboChart', 24, 216, 936, 280, {'Category': ['Calendar.Month'], 'Y': ['Sales.Revenue'], 'Y2': ['Sales.Revenue last year']}, 'Revenue by month, against last year', order=('Calendar.Month', 1), vc=panel),
    visual('clusteredBarChart', 24, 512, 460, 190, {'Category': ['Product.Product'], 'Y': ['Sales.Revenue']}, 'Best sellers', order=('Sales.Revenue', 2), vc=panel),
    visual('tableEx', 500, 512, 460, 190, {'Values': ['Store.Store', 'Store.Town', 'Sales.Revenue', 'Sales.Units sold', 'Sales.Growth on last year']}, 'Stores', order=('Sales.Revenue', 2), vc=panel),
    visual('columnChart', 976, 402, 280, 300, {'Category': ['Store.Store'], 'Series': ['Product.Category'], 'Y': ['Sales.Revenue']}, 'Revenue by store', order=('Sales.Revenue', 2), vc=panel),
]
stores_page = [
    title('Harbor Bakery', 'Stores and products'),
    visual('pivotTable', 24, 96, 760, 300, {'Rows': ['Store.Town', 'Store.Store'], 'Columns': ['Product.Category'], 'Values': ['Sales.Revenue']}, 'Revenue by store and category', vc=panel),
    visual('lineChart', 24, 412, 1232, 290, {'Category': ['Calendar.Month'], 'Y': ['Sales.Units sold'], 'Series': ['Product.Category']}, 'Units by month', order=('Calendar.Month', 1), vc=panel),
    visual('slicer', 800, 96, 456, 300, {'Values': ['Product.Product']}, vc=panel),
]
bg = {'background': [{'properties': {'color': color('#F6EFE6'), 'transparency': lit('0D')}}]}
def section(i, name, vs):
    return {'name': f'Section{i}', 'displayName': name, 'ordinal': i, 'width': 1280, 'height': 720, 'displayOption': 1, 'filters': '[]', 'config': json.dumps({'objects': bg}), 'visualContainers': vs}
theme = {'name': 'Harbor', 'dataColors': ['#B5651D', '#6B8F71', '#D9A441', '#7D5A50', '#4F6D7A', '#C97B63', '#A3B18A', '#E0C9A6'],
         'background': '#FFFFFF', 'foreground': '#3B2A1E', 'tableAccent': '#B5651D'}
json.dump(theme, open(os.path.join(R, 'StaticResources', 'RegisteredResources', 'Harbor.json'), 'w'), indent=1)
report = {'config': json.dumps({'version': '5.43', 'themeCollection': {'customTheme': {'name': 'Harbor.json', 'version': '5.43', 'type': 1}}, 'activeSectionIndex': 0}),
          'filters': '[]', 'layoutOptimization': 0,
          'resourcePackages': [{'resourcePackage': {'disabled': False, 'items': [{'name': 'Harbor.json', 'path': 'Harbor.json', 'type': 201}], 'name': 'RegisteredResources', 'type': 1}}],
          'sections': [section(0, 'Overview', overview), section(1, 'Stores', stores_page)]}
json.dump(report, open(os.path.join(R, 'report.json'), 'w'), indent=1)
json.dump({'version': '4.0', 'datasetReference': {'byPath': {'path': '../Harbor Bakery.SemanticModel'}, 'byConnection': None}}, open(os.path.join(R, 'definition.pbir'), 'w'), indent=1)
json.dump({'version': '1.0', 'artifacts': [{'report': {'path': 'Harbor Bakery.Report'}}], 'settings': {}}, open(os.path.join(ROOT, 'Harbor Bakery.pbip'), 'w'), indent=1)

print(ROOT, len(rows), 'rows')
