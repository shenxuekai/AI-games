// Both posters are original vector scenes, rendered as local assets with no fonts or remote dependencies.
const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
const svg=(content,attr='')=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" '+attr+'>'+content+'</svg>';
const seed=n=>()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
function grad(id,stops){
  return '<linearGradient id="'+id+'" x2="0" y2="1">'+stops.map((color,i)=>'<stop offset="'+i/(stops.length-1)+'" stop-color="'+color+'"/>').join('')+'</linearGradient>';
}
const rect=(x,y,w,h,fill)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+fill+'"/>';
const path=(d,fill)=>'<path d="'+d+'" fill="'+fill+'"/>';
const line=(d,color,width)=>'<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+width+'"/>';
function echo(background=false){
  const r=seed(32);
  const sky=many(125,i=>rect(r()*960,r()*300,i%4===0?3:2,2,i%3===0?'#ffdfc6':'#a8cafa'));
  const blocks=many(3,j=>many(26,i=>{
    const x=42*i-50+Math.round(r()*24),w=28+Math.round(r()*55),y=150+j*85+Math.round(r()*152),base=['#533886','#2d2466','#12183c'][j];
    return rect(x,y,w,540-y,base)+rect(x+6,y-12,18,12,base)+rect(x+15,y-36,2,27,base)+rect(x+15,y-36,2,3,'#ffad7b')+
      rect(x,y,w,3,j?'#8052ae':'#b260b2')+many(9,k=>rect(x+6+14*(k%3),y+12+Math.floor(k/3)*18,8,5,r()<.34?'#ff9984':'#6963c5'));
  }));
  const runner=(x,y,n)=>{
    const ink=['#285e97','#187f9a','#141739'][n],bright=['#788dff','#6dffee','#ffad36'][n];
    return '<g transform="translate('+x+' '+y+') scale(6)" opacity="'+[.46,.72,1][n]+'">'+
      many(4,i=>rect(-20+i*4,3+i*4,13,1,bright))+
      path('M5 0h11v2h3v9h-4v2h4v3h-5v3h-3v2h3v4h-4v-3H6v-3H4v4h-8v-4h4v-4h-4V7h5V4h4Z',ink)+
      path('M6 1h9v2h3v2H4V3h2ZM-5 7h6v9h-6ZM3 11h10v3H3zM0 16h4v3H0z',bright)+
      rect(9,6,8,3,'#5de8fa')+rect(10,6,2,3,'#fefffa')+rect(-5,9,6,2,'#ffe4ab')+rect(-2,19,4,2,bright)+rect(12,22,4,2,bright)+
      path('M4 10H-4V7h-6V4h-5v-3h7v2h5v3h7Z',n===2?'#ff4668':bright)+'</g>';
  };
  return svg('<defs>'+grad('night',['#110f39','#35266e','#e060a2','#ffa968'])+grad('sun',['#fff7aa','#ffaa61','#ff578f'])+
    '<clipPath id="bands">'+rect(0,0,960,144,'white')+many(12,i=>rect(0,146+i*14,960,13-i*.8,'white'))+'</clipPath></defs>'+
    rect(0,0,960,540,'url(#night)')+sky+'<circle cx="694" cy="172" r="145" fill="url(#sun)" clip-path="url(#bands)"/>'+
    line('M42 40l159 94M859 16L756 73M514 44l-72 40','#bbb6fe',2)+blocks+
    line('M110 0Q340 240 850 65Q906 78 980 130M110 0Q380 164 850 65','#181432',4)+
    rect(848,27,12,430,'#17163e')+rect(818,49,70,7,'#101432')+
    rect(0,456,960,84,'#101433')+rect(0,456,960,7,'#4bfdff')+
    many(19,i=>rect(i*56,470,42,10,i%3===0?'#db5782':'#45408b'))+
    (background?'':runner(300,313,0)+runner(458,303,1)+runner(616,304,2)+
    path('M801 166h-48v74h48v-19l36-18-36-18z','#df3d70')+path('M764 178h17v13h17v19h-17v14h-17z','#fff7a4')),'shape-rendering="crispEdges"');
}
function sea(){
  const r=seed(841);
  const clouds=many(10,i=>'<g opacity=".48" transform="translate('+r()*960+' '+(35+r()*164)+') scale('+(.4+r())+')">'+
    path('M-100 10q14-8 40-8q9-18 29-10q32-40 52-1q28-10 42 8l47 11Z','#fff8db')+'</g>');
  const ripples=many(180,i=>rect(960*r(),280+260*r(),6+46*r(),1+r()*2,i%4?'#b1f6de88':'#095b7680'));
  return svg('<defs>'+grad('day',['#5397ae','#dedbaf','#ffca83','#f4bd70'])+grad('ocean',['#8ed6c5','#218c9f','#0d496b'])+
    grad('linen',['#fffbe0','#ffe0a4','#d7975b'])+'</defs>'+rect(0,0,960,540,'url(#day)')+
    '<circle cx="671" cy="200" r="136" fill="#ffe6a5"/><circle cx="671" cy="200" r="115" fill="#fff2be"/>'+clouds+
    path('M0 294V143L56 100 93 148 141 133 278 208 302 202 406 261 494 253 543 273 663 230 726 254 824 162 851 181 960 74V303Z','#72a5a3')+
    path('M0 145L45 173 113 142 145 199 204 209 230 239 412 283 604 291 719 271 796 240 870 230 931 169 963 134V311H0Z','#326d79')+
    rect(0,276,960,264,'url(#ocean)')+ripples+'<g fill="#fff5b7" opacity=".68">'+many(35,i=>'<ellipse cx="'+(677+r()*72-36)+'" cy="'+(279+i*6)+'" rx="'+(12+i*r()*2)+'" ry="2"/>')+'</g>'+
    path('M0 217l58 15 37-26 51 19 31 29 51 4 18 33 84 29-330 12z','#144c59')+
    path('M98 237L110 107H136L151 237Z','#fcedc4')+path('M105 169l3-27h33l3 27zM102 206l2-15h41l2 15z','#ba5038')+
    rect(103,99,39,17,'#164556')+rect(109,83,28,18,'#ffe49b')+path('M101 84l22-17 22 17z','#ac4129')+
    '<g transform="rotate(-6 573 348)">'+
    line('M324 354L553 63 811 348M532 137L739 340M551 48V397M419 158V375M684 129V367','#173b50',4)+
    path('M553 56q46 12 116-11l-25 24 19 11q-42-4-110-2Z','#d95030')+
    path('M541 100Q426 203 456 314Q494 288 543 302Z','url(#linen)')+
    path('M563 96Q705 195 675 302Q640 271 563 305Z','url(#linen)')+
    path('M577 127Q649 200 653 266L631 231 605 235Z','#df7650')+
    path('M418 182Q351 261 345 339L415 321Z','url(#linen)')+path('M691 185Q752 232 775 323L695 308Z','url(#linen)')+
    path('M555 313Q634 299 708 342L554 359Z','#f0b673')+
    path('M322 337Q621 412 830 317L751 392Q601 430 408 396Z','#10344a')+
    line('M341 352Q540 405 796 345','#e89043',9)+many(9,i=>rect(427+i*36,379,13,6,'#f6b950'))+'</g>'+
    path('M250 388Q575 426 795 347Q730 403 509 430L267 414Z','#dbf9e1')+
    path('M960 320Q885 371 794 361Q669 469 173 442L0 413V540H960Z','#12607a')+
    line('M0 433Q370 506 684 420T960 383M370 517L580 491M665 495l176-55','#3e95a4',5)+
    many(6,i=>line('M'+(556+i*45)+' '+(25+r()*65)+'q9-3 16 5q6-10 15-10','#22475a',2)));
}
export const skyline=echo(true);
export const posters={'echo-express':echo(),'mist-voyage':sea()};
