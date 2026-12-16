// Original, resolution-independent cover illustrations. All shapes use the same 600 x 300 stage.
const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const dot=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
const box=(x,y,w,h,c,r=7)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'"/>';
const path=(d,c)=>'<path fill="'+c+'" d="'+d+'"/>';
const group=(spec,html)=>'<g transform="'+spec+'">'+html+'</g>';
const stroke=(d,c,w=8)=>'<path fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round" d="'+d+'"/>';
const snow='#fffef1',gold='#ffd162',leaf='#58d5a5',lava='#ef705f',lilac='#c9b1fc',sky='#8de3ff';
function star(x,y,r,c=gold){
  return group('translate('+x+' '+y+') scale('+r/20+')',path('M0-21 6-7 22-6 10 5 14 21 0 12 -14 21 -10 5 -22-6 -6-7Z',c));
}
const gem=(x,y,c)=>group('translate('+x+' '+y+')',path('M-42-14 -24-35 25-35 43-14 0 39Z',c)+path('M-42-14 0 39 -14-14 0-35 -24-35Z','#ffffff72')+path('M43-14 0 39 14-14 0-35 25-35Z','#23156133'));
const tree=(x,y,c)=>group('translate('+x+' '+y+')',box(-6,-12,12,52,'#a05842')+path('M0-78 41-14 26-14 50 15 -50 15 -26-14 -40-14Z',c)+path('M0-78 41-14 26-14 50 15 0 15Z','#182a4230'));
const fruit=(x,y,c)=>dot(x,y,48,c)+dot(x-19,y-18,10,'#ffffffa0')+group('translate('+x+' '+y+')',path('M-1-40 Q12-90 48-73 Q42-38-1-40',leaf));
const house=(x,y,c)=>group('translate('+x+' '+y+')',box(-59,-25,118,93,snow)+path('M-75-21 0-87 75-21Z',c)+box(-16,16,32,52,'#513758')+box(-46,3,19,25,gold)+box(27,3,19,25,gold));
const faces=[lava,gold,leaf,sky,lilac];
function symbol(slug,ink){
  const base=box(-122,72,244,17,ink,10)+box(-108,88,216,8,'#ffffff88');
  const tile=(x,y,c)=>box(x,y,44,44,c,9)+dot(x+13,y+12,5,'#ffffff9c');
  switch(slug){
    case 'tide-beacon':return base+path('M-44 80 -24-51 24-51 44 80Z',snow)+path('M-35 24 29-15 35 22-40 61Z',lava)+box(-28,-78,56,32,gold)+box(-43,-54,86,11,ink)+path('M-42-80 0-109 42-80Z',lava);
    case 'orchard-pairs':return fruit(-51,7,lava)+fruit(51,-9,gold);
    case 'paper-bridge':return stroke('M-130 77Q0-143 130 77',snow,24)+stroke('M-130 75Q0-145 130 75',lava,9)+star(0,-67,29);
    case 'prism-dock':return base+gem(-47,26,lilac)+gem(48,26,sky)+gem(0,-47,gold);
    case 'tea-stall':return base+stroke('M58-13C149-44 127 48 68 43',snow,18)+path('M-81-38H81Q78 78 0 78Q-78 78-81-38',snow)+box(-76,-42,152,20,'#75b966',18)+stroke('M-25-58Q-5-72-19-99 M15-57Q37-74 26-93',snow);
    case 'green-roof':return base+box(-69,-15,138,91,'#b76341')+box(-83,-23,166,23,lava)+path('M0-16Q-91-9-85-94Q-19-96 0-16 M0-16Q24-112 83-93Q86-15 0-16',leaf);
    case 'night-market':return base+box(-92,-42,184,122,snow)+box(-78,-5,156,62,ink)+seq(6,i=>box(-102+i*34,-60,34,65,i%2?gold:lava,13))+seq(5,i=>dot(-59+i*30,35,13,faces[i]));
    case 'bao-kitchen':return base+box(-104,1,208,80,'#b96835',21)+box(-106,12,212,16,gold)+seq(3,i=>group('translate('+((i-1)*61)+' '+(i%2?-42:-7)+')',path('M-40 8Q-51-32 0-56Q51-32 40 8Z',snow)+stroke('M-21-25L0-54 21-25','#ebb885',6)));
    case 'inn-lights':return base+house(-41,9,lava)+group('translate(79 24) scale(.62)',house(0,0,gold))+dot(85,-58,25,gold);
    case 'coral-front':return stroke('M0 86V-80 M-1 40Q-80 9-80-45 M0 26Q83-5 83-61 M-56-3V-71 M55-1V-23',lava,23)+seq(4,i=>dot([-80,-56,0,83][i],[-48,-71,-82,-61][i],13,gold));
    case 'silk-road':return path('M-147 69Q-51-80 83 70Z',gold)+path('M-43 70Q76-26 147 68Z','#ee9545')+stroke('M44 30Q38-52 64-65','#984623',12)+path('M54-55Q-23-61-34-14Q-18-71 54-55Q0-126-24-83Q21-107 54-55Q111-114 130-75Q90-87 54-55Q134-73 135-14Q117-58 54-55',leaf);
    case 'fox-circle':return path('M-95-92 -29-64 26-64 95-92 77 23 0 88 -77 23Z','#ff9544')+path('M-77 23Q-34-3 0 53Q34-3 77 23L0 88Z',snow)+dot(-36,-5,8,ink)+dot(36,-5,8,ink)+dot(0,56,10,ink);
    case 'line-grove':return tree(-80,22,gold)+tree(80,22,lava)+group('scale(1.4)',tree(0,9,leaf));
    case 'wind-grid':return base+box(-9,-10,18,90,snow)+seq(3,i=>group('translate(0 -21) rotate('+i*120+')',path('M0 0-14-78 9-80 25-37Z',i===1?gold:snow)))+dot(0,-21,11,lava);
    case 'gravity-well':return dot(56,1,79,gold)+dot(83,-24,20,'#e69043')+dot(37,32,11,'#e69043')+stroke('M-122 78Q-94-178 52 23',snow,5)+box(-96,-63,40,40,lava);
    case 'hill-slide':return path('M-171 70 -40-95 89 70Z',snow)+path('M-95 70 53-58 146 70Z',sky)+group('rotate(23)',stroke('M-50 18H60Q92 18 90 2',lava,14)+box(-48,-9,100,14,ink));
    case 'mirror-ray':return path('M0-90 94 75-94 75Z',sky)+path('M0-90 94 75 23 41Z',lilac)+stroke('M-150 23H-28L79-56',snow)+stroke('M-30 23L112-1',gold)+stroke('M-30 23L126 64',lava);
    case 'balance-bay':return base+path('M0-30 44 75-44 75Z',gold)+group('rotate(-8)',box(-129,-20,258,12,ink)+gem(-78,-60,sky)+dot(81,-54,34,lava));
    case 'orbit-window':return dot(0,0,73,'#ed735c')+group('rotate(-21)',stroke('M-66-19C-210-20-111 41 0 33S157-11 64-21',gold,15))+dot(-77,-65,15,sky);
    case 'star-foundry':return star(2,-1,86)+star(-103,37,23,snow)+star(93,-61,18,snow);
    case 'fruit-stack':return fruit(-52,40,lava)+fruit(52,40,leaf)+fruit(0,-46,gold);
    case 'moss-chain':return stroke('M-101 44 -42-42 36 42 99-43',snow,13)+seq(4,i=>dot([-101,-42,36,99][i],i%2?-42:42,31,leaf)+dot([-112,-53,25,88][i],i%2?-54:30,6,snow));
    case 'ink-mix':return seq(3,i=>group('translate('+((i-1)*63)+' '+(i%2?-24:20)+')',path('M0-72Q-93 58 0 58Q93 58 0-72',[lava,sky,gold][i])+dot(-12,5,10,snow)));
    case 'rune-bag':return path('M-38-51-55-91H55L38-51Q163 89 0 89Q-163 89-38-51',lava)+box(-48,-59,96,12,gold)+star(0,16,35);
    case 'peak-view':return path('M-136 77-27-100 96 77Z',sky)+path('M-68-33-27-100 21-31-7-41-28-23-46-44Z',snow)+tree(77,32,leaf);
    case 'stargazer':return base+stroke('M-60 77 0-18 60 77',ink,15)+group('rotate(-26)',box(-105,-57,183,52,snow)+box(48,-68,41,75,lava)+box(-120,-45,25,28,gold))+star(88,-87,13);
    case 'windmill':return seq(4,i=>group('rotate('+i*90+')',path('M0 0-64-92 8-92 34-36Z',faces[i])))+dot(0,0,13,snow);
    case 'pocket-loop':return seq(12,i=>tile(i%4*52-102,Math.floor(i/4)*53-76,[0,4,5,6,10,11].includes(i)?gold:snow))+stroke('M-80-55V0H24V54H78',lava);
    case 'shadow-code':return seq(3,i=>seq(4,j=>dot(j*57-85,i*57-57,23,faces[(j+i)%4])));
    case 'kite-step':return stroke('M0 29Q-101 109 27 83',ink,5)+path('M-74-34 0-95 74-34 0 54Z',gold)+path('M-74-34 0-95V54L74-34Z',lava);
    case 'wave-cut':return seq(3,i=>group('translate('+((i-1)*53)+' '+i*19+')',path('M-124 37Q-21 23-39-85Q12-107 24-17Q28 36 120 37Z',[snow,sky,'#148cc2'][i])));
    case 'color-switch':return seq(4,i=>group('rotate('+i*90+')',path('M0-90A90 90 0 0 1 90 0L45 0A45 45 0 0 0 0-45Z',faces[i])))+dot(0,0,32,snow);
    case 'parcel-sort':return base+box(-84,-68,168,144,gold)+box(-13,-68,26,144,lava)+box(-84,-20,168,22,lava)+box(30,23,35,26,snow);
    case 'train-time':return base+box(-111,-60,222,114,lava,29)+seq(3,i=>box(-92+i*65,-41,55,42,snow))+dot(-64,57,20,ink)+dot(64,57,20,ink)+box(-54,-77,108,18,gold);
    default:throw Error(slug);
  }
}
export function poster(g,colors) {
  const [ink,tint,main]=colors;
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300"><defs><linearGradient id="d" x2=".3" y2="1"><stop stop-color="'+ink+'"/><stop offset="1" stop-color="'+main+'"/></linearGradient></defs>'+
    box(0,0,600,300,'url(#d)',0)+dot(300,150,135,'#ffffff15')+dot(300,150,112,'#ffffff17')+
    seq(18,i=>star((i*149+35)%600,(i*37+61)%300,i%3===0?7:3,'#ffffff85'))+
    path('M0 201Q139 125 300 251Q474 167 600 193V300H0Z','#ffffff20')+
    path('M0 221Q161 276 300 239Q470 196 600 245V300H0Z',tint+'44')+
    group('translate(300 147)',symbol(g.slug,ink))+'</svg>';
}
