/** Let a dropdown keep native single-choice behaviour and offer a separate
 * keyboard-accessible checklist for applying several changes at once. */
export function multipleChoices(
  name: string,
  choices: () => { items: string[]; initial: number[] },
  language: string | undefined,
  apply: (indices: number[]) => void
) {
  const ru = language?.startsWith('ru'), fr = language?.startsWith('fr');
  const strings = ru
    ? ['Выбрать несколько…', 'Поиск', 'Сбросить', 'Отмена', 'Применить', 'Выбрано', 'Нет совпадений']
    : fr
      ? ['Sélection multiple…', 'Rechercher', 'Effacer', 'Annuler', 'Appliquer', 'Sélection', 'Aucun résultat']
      : ['Select multiple…', 'Search', 'Clear', 'Cancel', 'Apply', 'Selected', 'No matches'];
  const option = new Option(strings[0], 'multi');
  const open = (select: HTMLSelectElement) => {
    const { items, initial } = choices();
    const current = new Set(initial);
    const dialog = document.createElement('dialog');
    dialog.className = 'pv-choice-dialog';
    dialog.setAttribute('aria-label', name);
    const heading = document.createElement('strong');
    heading.textContent = name;
    const search = document.createElement('input');
    search.type = 'search';
    search.placeholder = strings[1];
    search.setAttribute('aria-label', strings[1]);
    const list = document.createElement('div');
    list.className = 'pv-choice-list';
    const status = document.createElement('output');
    const update = () => { status.textContent = strings[5] + ' · ' + current.size; };
    const rows = items.map((text, index) => {
      const row = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = current.has(index);
      checkbox.onchange = () => {
        if (checkbox.checked) current.add(index);
        else current.delete(index);
        update();
      };
      row.append(checkbox, text);
      list.append(row);
      return { row, checkbox, key: text.toLocaleLowerCase() };
    });
    const empty = document.createElement('span');
    empty.textContent = strings[6];
    empty.hidden = true;
    list.append(empty);
    search.oninput = () => {
      const needle = search.value.trim().toLocaleLowerCase();
      let count = 0;
      for (const { row, key } of rows) {
        row.hidden = !key.includes(needle);
        if (!row.hidden) count++;
      }
      empty.hidden = count !== 0;
      list.scrollTop = 0;
    };
    const actions = document.createElement('div');
    actions.className = 'pv-choice-actions';
    function button(text: string, click: () => void) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'pv-btn';
      el.textContent = text;
      el.onclick = click;
      actions.append(el);
    }
    button(strings[2], () => {
      for (const { checkbox } of rows) checkbox.checked = false;
      current.clear();
      update();
    });
    button(strings[3], () => dialog.close());
    button(strings[4], () => {
      const indices = [...current].sort((a, b) => a - b);
      dialog.close();
      apply(indices);
    });
    update();
    dialog.append(heading, search, list, status, actions);
    dialog.onclose = () => dialog.remove();
    // Keep the dialog inside the fullscreen element, outside every visual.
    (select.closest('.pv-root') ?? document.body).append(dialog);
    dialog.showModal();
  };
  return { option, open };
}
