import { CheckCircle2, CircleAlert, CircleSlash } from 'lucide-react'
import type { PbixFile } from 'pbixview'
import type { Language } from './i18n'
import { getInitialLanguage } from './i18n'

export type Item = { id:string; name:string; size:number; favorite?:boolean }
export type Profile = { theme:'light'|'dark'|'system'; language:Language; history:boolean; items:Item[] }
declare global {
  interface Window {
    pbixDesktop?: {
      profile(): {profile?: Profile; launch?:string}
      identify(file: File): string
      save(data:Profile): boolean
      reopen(id:string): Promise<{name:string; bytes:Uint8Array} | null>
      defaults(): Promise<boolean>
    }
  }
}

const desktop = window.pbixDesktop?.profile()
export const launch = desktop?.launch
const key = 'pbix-workspace'
export function initialProfile(): Profile {
  const defaults:Profile = {theme:'light',language:getInitialLanguage(),history:true,items:[]}
  try {
    const value:Profile | undefined = desktop ? desktop.profile : JSON.parse(localStorage.getItem(key) || 'null')
    if (!value || !Array.isArray(value.items)) return defaults
    return {
      theme: ['system','dark','light'].includes(value.theme) ? value.theme : 'light',
      language: value.language === 'en' ? 'en' : 'ru',
      history: value.history !== false,
      items:value.items.filter(i=>typeof i?.name==='string' && typeof i.id==='string' && Number.isFinite(i.size) &&
        (value.history !== false || i.favorite===true)),
    }
  } catch { return defaults }
}

export function persist(data:Profile) {
  try {
    if (window.pbixDesktop) return window.pbixDesktop.save(data)
    localStorage.setItem(key,JSON.stringify(data))
    localStorage.setItem('pbix-language',data.language)
    return true
  } catch { return false }
}

export function remember(profile:Profile, item:Item, toggle=false):Profile {
  const old = profile.items.find(i=>i.id===item.id)
  const favorite = toggle ? !old?.favorite : !!old?.favorite
  if (!profile.history && !toggle && !favorite) return profile
  const rest = profile.items.filter(i=>i.id!==item.id)
  const items = profile.history || favorite ? [{...item,favorite},...rest] : rest
  let count = 0
  return {...profile,items:items.filter(i=>i.favorite || ++count<=10)}
}

export function labels(language:Language) {
  const choose = (ru:string,en:string)=>language==='ru'?ru:en
  return {
    settings:choose('Настройки','Settings'), theme:choose('Тема интерфейса','Interface theme'),
    light:choose('Светлая','Light'), dark:choose('Тёмная','Dark'), system:choose('Как в системе','System'),
    history:choose('Сохранять недавние отчёты','Remember recent reports'),
    detail:choose('До 10 недавних файлов. При отключении останется только избранное.','Up to 10 recent files. Turning this off keeps only favorites.'),
    privacy:window.pbixDesktop ? choose('Имена и пути хранятся в профиле на этом компьютере.','File names and paths are stored in your profile on this computer.') :
      choose('В браузере сохраняются имена и размеры. Для повторного открытия выберите файл ещё раз.','This browser stores names and sizes. To reopen, select the file again.'),
    clear:choose('Очистить недавние','Clear recent'),
    failed:choose('Не удалось сохранить настройки на диске.','Cannot save settings to disk.'),
    defaultTitle:choose('Открывать .pbix в PBIX Local','Open .pbix with PBIX Local'),
    defaultText:choose('В Проводнике нажмите правой кнопкой на файл .pbix → «Открыть с помощью» → «Выбрать другое приложение». Укажите переносимый EXE и выберите «Всегда». После перемещения EXE выбор нужно повторить.','In File Explorer, right-click a .pbix file → Open with → Choose another app. Select the portable EXE and choose Always. Repeat if you move the EXE.'),
    defaults:choose('Приложения по умолчанию в Windows','Default apps in Windows'),
    defaultError:choose('Откройте параметры Windows вручную.','Open Windows Settings manually.'),
    recent:choose('Недавние','Recent'), favorite:choose('Избранное','Favorites'),
    pin:choose('Добавить в избранное','Add to favorites'), unpin:choose('Убрать из избранного','Remove from favorites'),
    remove:choose('Убрать из списка','Forget'), empty:choose('Нажмите звезду рядом с отчётом, чтобы добавить его сюда.','Select the star next to a report to add it here.'),
    tabs:choose('Открытые отчёты','Open reports'), home:choose('Главная','Home'),
    again:choose('Выберите файл повторно','Select the file again'),
    check:choose('Совместимость','Compatibility'), loading:choose('Чтение модели и страниц','Reading the model and pages'),
    missing:choose('Не удалось прочитать файл. Проверьте его расположение или выберите файл заново.','Cannot read this file. Check its location or select it again.'),
  }
}

export function diagnostics(file:PbixFile|null, host:HTMLElement, language:Language) {
  const tr = (ru:string,en:string)=>language==='ru'?ru:en
  const full:string[] = [], approx:string[] = [], missing:string[] = []
  const pages = file?.report?.pages ?? []
  if (!file) missing.push(tr('Файл не удалось открыть. См. сообщение в области просмотра.','File could not be opened. See the message in the viewer.'))
  if (pages.length) full.push(tr('Макет прочитан. Страниц','Layout read. Pages')+' · '+pages.length)
  if (file?.model) full.push(tr('Структура модели прочитана. Таблиц','Model structure read. Tables')+' · '+file.model.tables.length)
  if (file?.queries.length) full.push(tr('Доступен текст запросов','Query text available')+' · '+file.queries.length)
  if (file?.modelError) missing.push(tr('Не удалось прочитать модель.','Cannot read the model.'))
  if (file?.reportError) missing.push(tr('Не удалось прочитать макет.','Cannot read the layout.'))
  if (file?.live || file?.noData) missing.push(tr('Нет локальных строк для расчёта. Подключение к источнику и обновление данных не выполняются.','No cached rows for calculations. Live connections and data refresh are unavailable.'))
  if (file?.model && !file.noData) approx.push(tr('Расчёты DAX и фильтры выполняются локально. Сложные выражения могут дать другие итоги.','DAX and filters run locally. Complex expressions can give different totals.'))
  if (pages.length) approx.push(tr('Шрифты, подписи и графика могут отличаться от Power BI.','Fonts, labels and graphics may differ from Power BI.'))
  const visuals = pages.flatMap(p=>p.visuals)
  const maps = visuals.filter(v=>/map|esri/i.test(v.type)).length
  const custom = visuals.filter(v=>file?.report?.custom.has(v.type)).length
  if (maps) approx.push(tr('Карты используют локальную географию','Maps use local geography')+' · '+maps)
  if (custom) approx.push(tr('Сторонние визуалы могут отображаться упрощённо','Custom visuals may use simplified rendering')+' · '+custom)
  const alternatives = new Set([...host.querySelectorAll<HTMLElement>('[data-fallback]')].map(el=>el.dataset.fallback))
  if (alternatives.size) approx.push(tr('Упрощённое представление','Alternative view')+' · '+[...alternatives].join(', '))
  const failed = [...host.querySelectorAll<HTMLElement>('[data-unsupported]')]
  if (failed.length) missing.push(tr('Не отрисованы','Not rendered')+' · '+failed.map(el=>el.dataset.unsupported).join(', '))
  if (host.querySelector('.pv-missed:not([hidden])')) missing.push(tr('Часть фильтров не применена.','Some filters were not applied.'))
  if (host.querySelector('.pv-flag')) approx.push(tr('Некоторые результаты сокращены.','Some results were truncated.'))
  const warnings = new Set<string>()
  for (const node of host.querySelectorAll<HTMLElement>('.pv-warn:not([hidden])')) {
    const type = node.closest<HTMLElement>('[data-visual-type]')?.dataset.visualType
    const message = node.innerText.trim()
    if (message) warnings.add(type ? type+' · '+message : message)
  }
  approx.push(...warnings)
  if (host.querySelector('.pv-wait,[aria-busy=true]')) approx.push(tr('Расчёты ещё идут. Повторите проверку после загрузки.','Still calculating. Check again when ready.'))
  return [
    {icon:CheckCircle2,label:tr('Поддерживается полностью','Fully supported'),lines:full},
    {icon:CircleAlert,label:tr('Приближённо','Approximate'),lines:approx},
    {icon:CircleSlash,label:tr('Недоступно','Unavailable'),lines:missing},
  ]
}
