/** One cancellable foreground operation per report. */
export function beginExport(host: HTMLElement, label: string, cancelLabel: string) {
  const controller = new AbortController();
  const { signal } = controller;
  const panel = document.createElement('div');
  panel.className = 'pv-progress';
  panel.setAttribute('role','status');
  const text = document.createElement('span');
  text.textContent = label;
  const bar = document.createElement('progress');
  bar.setAttribute('aria-label', label);
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = cancelLabel;
  const close = () => panel.remove();
  button.onclick = () => controller.abort();
  signal.addEventListener('abort', close, { once: true });
  panel.append(text,bar,button);
  host.append(panel);
  return {
    signal, close, cancel: () => controller.abort(),
    progress(done: number, total: number) {
      signal.throwIfAborted();
      bar.max = Math.max(1,total);
      bar.value = done;
      text.textContent = label + ' ' + Math.floor(done * 100 / bar.max) + '%';
    },
  };
}
