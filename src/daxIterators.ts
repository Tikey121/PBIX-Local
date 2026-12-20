import { Ctx, compare, type Engine, type Node, type Value } from 'daxlang';

const directAggregates = new Set(['MIN', 'MAX', 'SUM', 'AVERAGE', 'SELECTEDVALUE', 'COUNT', 'COUNTA', 'DISTINCTCOUNT']);
const comparisons = new Set(['=', '==', '<>', '>', '>=', '<', '<=']);

/** Reuse iterator invariants within one engine. These caches must never be
 * shared between the full model and a role's view of the model. */
export function reuseIteratorValues(engine: Engine) {
  const evaluate = engine.eval.bind(engine);
  type Result = ReturnType<typeof evaluate>;
  const byContext = new WeakMap<Ctx, WeakMap<Node, Result>>();
  // RANKX(ALL(axis), [measure]) compares every point to the same set.
  // Limit reuse to one query, one grouping column and unchanged outer
  // filters. A different role has its own Engine and its own cache.
  const query = engine.query.bind(engine);
  let ranks: Map<Node, Value[]> | undefined;
  engine.query = (...args) => {
    const previous = ranks;
    ranks = args[0].length === 1 ? new Map() : undefined;
    try { return query(...args); } finally { ranks = previous; }
  };
  engine.eval = (n, env) => {
    if (ranks && !engine.stepwise && n.k === 'call' && n.fn === 'RANKX' && n.args.length === 2 &&
        !env.frames.length && !env.vars && !env.applied?.length && env.ctx.scope.size === 1) {
      const [all, metric] = n.args;
      const field = all?.k === 'call' && all.fn === 'ALL' && all.args.length === 1 ? all.args[0] : undefined;
      const column = field?.k === 'col' && field.table && !field.level ? engine.colOf(field,env) : undefined;
      const {ctx} = env, selected = ctx.selected;
      if (selected && column && ctx.scope.has(column) && typeof ctx.cols.get(column) === 'number' &&
          metric?.k === 'col' && engine.measureOf(metric) && !ctx.rels.size && !selected.rels.size &&
          !ctx.tuples.length && !selected.tuples.length && !ctx.rows.length && !selected.rows.length &&
          ctx.cols.size === selected.cols.size + (selected.cols.has(column) ? 0 : 1) &&
          [...ctx.cols].every(([key, value]) => key === column || selected.cols.get(key) === value)) {
        let population = ranks.get(n);
        if (!population) {
          population = engine.over(engine.tableOf(all,env),env,e => engine.val(metric,e));
          ranks.set(n,population);
        }
        const value = engine.val(metric,env);
        const blank = typeof value === 'string' ? '' : 0;
        let rank = 1;
        for (const x of population) if (compare(x ?? blank, value ?? 0) > 0) rank++;
        return rank;
      }
    }
    // A direct, qualified aggregate reads the filter context. Running it
    // inside FILTER or X iterators does not itself perform context transition.
    // Do not cache measures, variable references or expressions with an
    // alternate result: they may depend on the individual row.
    if (!engine.stepwise && env.frames.length && n.k === 'call' && n.args.length === 1 &&
        n.args[0]?.k === 'col' && n.args[0].table && !n.args[0].level && directAggregates.has(n.fn)) {
      let memo = byContext.get(env.ctx);
      if (!memo) byContext.set(env.ctx, memo = new WeakMap());
      const hit = memo.get(n);
      if (hit !== undefined) return hit;
      const value = evaluate(n, env);
      memo.set(n, value);
      return value;
    }
    return evaluate(n, env);
  };

  const calculate = engine.calculate.bind(engine);
  const pairs = new WeakMap<Node, Ctx['tuples']>();
  engine.calculate = (args, env) => {
    const n = args[0];
    // CALCULATE(..., T[A] = T[B]) enumerates ALL(T[A], T[B]) before
    // applying its result to each group. Only those two columns participate
    // in this predicate. Evaluate it once with daxlang's own BLANK and type
    // rules, then reapply the tuple filter after each row transition.
    if (!engine.stepwise && args.length === 1 && n?.k === 'bin' && comparisons.has(n.op) &&
        n.a.k === 'col' && n.b.k === 'col' && n.a.table && n.a.table === n.b.table &&
        n.a.level === undefined && n.b.level === undefined && n.a.name.toLowerCase() !== n.b.name.toLowerCase()) {
      let filter = pairs.get(n);
      if (!filter) {
        const base = calculate(args, { ...env, ctx: new Ctx(), frames: [] });
        if (base.tuples.length !== 1 || base.rows.length || base.cols.size) return calculate(args, env);
        pairs.set(n, filter = base.tuples);
      }
      const ctx = engine.transition(env).clone();
      engine.put(ctx, filter, false);
      return ctx;
    }
    return calculate(args, env);
  };
}
