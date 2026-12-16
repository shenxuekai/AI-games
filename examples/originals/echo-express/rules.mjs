import {board, take} from './engine.mjs';
import {points} from './score.mjs';
import {layouts} from './levels.mjs';
export const levels=layouts.map(board);
export const chapters=['初灯街区','逆流货场','悬空车站','凝时高塔','重影天际'];
export const levelName = index=>chapters[Math.floor(index/12)]+'  ·  '+String(index%12+1).padStart(2,'0');
export function replay(proof){
  if(!Array.isArray(proof)||!proof.length||proof.length>levels.length)return null;
  for(let i=0;i<proof.length;i++)if(!take(levels[i],proof[i]))return null;
  return points(proof);
}
