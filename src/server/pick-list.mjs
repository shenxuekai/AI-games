// Isomorphic and deliberately free of browser storage, server data access and account identifiers.
// Input order is the global quality order. Personal scores are bounded so replaying cannot dominate.
/**
 * @template {{slug:string,title:string,category:string,inputMode:string}} T
 * @param {T[]} catalog
 * @param {{slug:string,plays:number,stars:number,liked:number}[]} signals
 * @param {string[]} favorites
 */
export function pickList(catalog,signals,favorites) {
  const saved = new Set(favorites);
  const bySlug = new Map(signals.map(s=>[s.slug,s]));
  const seen = new Set();
  const avoid = new Set();
  const category = new Map();
  const controls = new Map();
  const examples = new Map();
  for (const g of catalog) {
    const entry=bySlug.get(g.slug);
    if (!entry && !saved.has(g.slug)) continue;
    seen.add(g.slug);
    const stars=entry?.stars ?? 0;
    if (stars>0 && stars<=2) { avoid.add(g.slug); continue; }
    const strength = Math.min(3, Math.log2(1+(entry?.plays ?? 0))) +
      (entry?.liked ? 3 : 0) + (saved.has(g.slug) ? 3 : 0) + Math.max(0,stars-3)*2;
    if (!strength) continue;
    category.set(g.category,(category.get(g.category) ?? 0)+strength);
    controls.set(g.inputMode,(controls.get(g.inputMode) ?? 0)+strength);
    const example = examples.get(g.category);
    if (!example || strength>example.strength) examples.set(g.category,{strength, title:g.title});
  }
  const topCategory=Math.max(1,...category.values());
  const topControl=Math.max(1,...controls.values());
  const items=catalog.flatMap((game,index)=>{
    if (avoid.has(game.slug)) return [];
    const history=seen.has(game.slug);
    const example=examples.get(game.category);
    const affinity=(category.get(game.category) ?? 0)/topCategory;
    const input=(controls.get(game.inputMode) ?? 0)/topControl;
    const weight=affinity*6 + input*2 + 3*(1-index/catalog.length) - (history?12:0);
    const reason=history ? '再玩一次' : example ? '和《'+example.title+'》同类'
      : input ? '熟悉的操作方式' : '探索其他类型';
    return [{game,reason,weight}];
  }).sort((a,b)=>b.weight-a.weight);
  return {personal:category.size>0 || avoid.size>0,items};
}
