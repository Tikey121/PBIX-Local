import { expect, it } from 'vitest';
import { runInNewContext } from 'node:vm';
import { frameDocument } from '../src/custom.js';

it.each([
  ['5.11.0', ['create', 'update']],
  ['1.0.0', ['create', 'init', 'update']],
  [undefined, ['create', 'init', 'update']],
] as const)('initialises the visual exactly once for API %s', (apiVersion, expected) => {
  const html = frameDocument({ name: 'Sample', js: '', css: '', capabilities: {}, r: false }, 'sample', []);
  const boot = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
  const calls: string[] = [];
  const el = {}, wrapped = {};
  const sample = { apiVersion, create({ element }: { element: object }) {
    expect(element).toBe(el);
    calls.push('create');
    return {
      init(options: { element: object }) { calls.push('init'); expect(options.element).toBe(wrapped); },
      update(options: {viewport:{width:number}}) { expect(options.viewport.width).toBe(455); calls.push('update'); },
    };
  } };
  let send!: (message: unknown) => void;
  runInNewContext(boot, {
    window: {
      powerbi: { visuals: { plugins: { sample } }, extensibility: {} },
      __guid: 'sample', jQuery: () => wrapped,
      addEventListener(_: string, listener: typeof send) { send = listener; },
    },
    document: { getElementById: () => el }, innerWidth: 0, innerHeight: 200,
    parent: { postMessage({ pv }: { pv: string }) { expect(pv).not.toBe('error'); } },
  });
  send({ data: { pv: 'data', dataView: {}, viewport:{width:455,height:300} } });
  expect(calls).toEqual(expected);
});
