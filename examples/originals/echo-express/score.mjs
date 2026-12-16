// In 60 levels there are at most 180 echoes and 24,000 ticks.
const weight=24001, clear=181*weight;
export function cost(record){
  const n=record.split('/').length-1;
  return n*weight+record.length-n;
}
export function points(records){
  return records.reduce((sum,line)=>sum+clear-cost(line),0);
}
export function breakdown(score){
  const levels=Math.ceil(score/clear),penalty=levels*clear-score;
  return {levels,echoes:Math.floor(penalty/weight),seconds:(penalty%weight)/5};
}
