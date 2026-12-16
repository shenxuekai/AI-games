import {active,pad,gate,position,switches,moves} from './engine.mjs';

const palette=['#4cf6fc','#ff89cb','#bd9eff'];
const signs=['A','B','C'];
const courier=[
 '   ooooo   ',
 '  ooooooo  ',
 '  okkkkkoo ',
 '  okcwwck  ',
 'rrrrkkkko  ',
 'oggrrrrk   ',
 'oggoookko  ',
 'okkookk k  ',
 '   kkkk    ',
 '   kk kk   ',
 '  oo   oo  '
];
const ink={o:'#ff952f',g:'#ffe894',c:'#00ebff',w:'#eeffff',k:'#13132c',r:'#f53755'};
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
export function scene(canvas,b,skin,mailbox){
  const inkSuit={...ink,o:skin[2],r:skin[3]};
  const sparks=[];
  function burst(cell,color,count=16){
    if(reduced)return;
    const [x,y]=xy(cell);
    for(let i=0;i<count;i++){
      const a=i*2.4,r=18+Math.random()*38;
      sparks.push({x,y,color,t:performance.now(),dx:Math.cos(a)*r,dy:Math.sin(a)*r});
    }
  }
  const ctx=canvas.getContext('2d');
  const W=(b.w-2)*50+14,H=(b.h-2)*50+22;
  canvas.width=W*2;canvas.height=H*2;
  canvas.style.aspectRatio=W+'/'+H;
  const xy=p=>[p%b.w*50-18,Math.floor(p/b.w)*50-18];
  const box=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
  function text(x,y,t,c='#fff',size=18){
    ctx.fillStyle=c;ctx.textAlign='center';ctx.font='900 '+size+'px monospace';ctx.textBaseline='middle';ctx.fillText(t,x,y);
  }
  function glow(c){ctx.shadowColor=c;ctx.shadowBlur=reduced?0:14;}
  function point(e){
    const rect=canvas.getBoundingClientRect();
    const x=Math.floor(((e.clientX-rect.left)*W/rect.width-7)/50)+1;
    const y=Math.floor(((e.clientY-rect.top)*H/rect.height-7)/50)+1;
    if(x<1||x>b.w-2||y<1||y>b.h-2)return -1;
    return y*b.w+x;
  }
  function actor(p,prev,c,dt,t,j){
    const [x,y]=xy(p),[a,h]=xy(prev);
    const v=reduced?1:Math.min(1,dt/.8);
    const moving=prev!==p&&Math.abs(x-a)+Math.abs(y-h)<60;
    const px=moving?x*v+a*(1-v):x,py=moving?y*v+h*(1-v):y;
    ctx.save();
    ctx.translate(Math.round(px),Math.round(py)-3-(moving?Math.round(3*Math.sin(v*Math.PI)):0));
    if(c){ctx.globalAlpha=.77;glow(c);box(-14,18,28,3,c);ctx.shadowBlur=0;}
    else box(-14,17,28,3,'#0007');
    if(x<a)ctx.scale(-1,1);
    for(let i=0;i<courier.length;i++)for(let k=0;k<11;k++){
      const pixel=courier[i][k];
      if(!ink[pixel])continue;
      const stride=moving&&i>8&&(t%2===1)?(k>5?-3:3):0;
      box(-16+k*3+stride,-17+i*3,3,3,!c?inkSuit[pixel]:pixel==='k'?'#144465':pixel==='w'?'white':c);
    }
    ctx.restore();
    if(c){box(px-21,py-21,12,12,'#11192d');text(px-15,py-14,j+1,c,11);}
  }
  function draw(s,ghosts,prev,dt,t,route=[]){
    ctx.setTransform(2,0,0,2,0,0);ctx.clearRect(0,0,W,H);
    const on=switches(b,s,ghosts);
    const pulse=reduced?0:Math.sin(t/360);
    for(let i=0;i<b.cells.length;i++){
      const c=b.cells[i];if(c==='#')continue;
      const [x,y]=xy(i),a=pad(c),g=gate(c);
      const lit=active(c,s.clock);
      if(b.cells[i+b.w]==='#'){
        box(x-23,y+23,46,8,'#080e2d');box(x-22,y+25,44,2,'#434373');
        box(x+9,y+25,8,2,'#5bcaff');
      }
      if(c==='='&&!lit){
        box(x-22,y-22,44,44,'#121a3d');
        const offset=Math.sin((s.clock%10-4)*Math.PI/6)*15;
        for(let j=-1;j<=1;j++)box(x-17,y+offset+j*6,34,3,'#7c86a8');
      }else{
        box(x-24,y-24,48,48,'#445780');
        box(x-23,y-23,46,45,route.includes(i)?'#425194':'#26375d');
        box(x-21,y-21,42,3,'#324570');box(x-19,y+17,3,2,'#56658d');
        if(c==='=')for(let j=-2;j<=2;j++)box(x-18,y+j*7,36,3,'#59dcd2');
      }
      if(a>=0||g>=0){
        const index=a>=0?a:g,col=palette[index],open=on&(1<<index);
        if(a>=0){
          ctx.beginPath();ctx.arc(x,y,18,0,Math.PI*2);
          ctx.strokeStyle=col;ctx.lineWidth=3;ctx.fillStyle=open?col:'#13193b';ctx.fill();ctx.stroke();
          text(x,y+1,signs[a],open?'#152248':col);
          if(open)box(x-17,y+19,34,3,col);
        }else{
          for(const d of [-22,17])box(x+d,y-22,5,44,col);
          if(!open){
            box(x-16,y-20,32,40,'#0c152e');
            for(let k=-2;k<=2;k++)box(x-16,y+k*7,32,2,col+'66');
            box(x-11,y-11,22,22,'#0c152e');text(x,y+1,signs[g],col);
          }else text(x,y+1,'✓',col);
        }
      }
      if(i===mailbox)text(x,y+pulse*2,'✉','#ffb7e1',21);
      if(c==='S'){text(x,y+1,'出','#7c9ee0',16);}
      if(c==='*'&&!(s.bag&(1<<b.stars.indexOf(i)))){
        const h=y+2*pulse;
        glow('#ffbd49');box(x-11,h-9,22,20,'#ff9c2c');ctx.shadowBlur=0;
        box(x-11,h-10,22,5,'#ffdc86');box(x-3,h-10,6,9,'#fff4c6');box(x+3,h+4,6,3,'#b6552c');
      }
      if(c==='E'){
        const live=s.bag===b.packages&&on===b.full;
        box(x-11,y-15,3,31,'#fff');box(x-8,y-15,22,15,'#55ffae');box(x-14,y+15,28,3,'#57f7ae');
        text(x+4,y-7,live?'✓':'◆','#064c4b',12);
      }
      if(c==='+'&&!s.latched&&!s.charge)text(x,y,'ϟ','#ffeb68',34);
      if(c==='~'){
        if(!lit){glow('#f7447b');for(let j=-1;j<=1;j++)box(x-19,y+j*11,38,3,'#ff638d');ctx.shadowBlur=0;}
        else text(x,y,'· ·','#73ffaa',16);
      }
      if(c==='x'){glow('#cb56ff');text(x,y,'◎','#ff8afb',30);ctx.shadowBlur=0;}
      if(c==='!')text(x,y,'!','#ff797a',28);
      if('^>v<'.includes(c))text(x,y+1,'↑→↓←'['^>v<'.indexOf(c)],'#c2edff',26);
      if(c==='~'||c==='=')box(x-22,y+20,44*(1-(s.clock%10)/10),2,'#fff');
    }
    ghosts.forEach((track,j)=>{
      const col=palette[j];
      ctx.beginPath();
      for(let t=0;t<track.length;t++){
        const [x,y]=xy(track[t]);
        if(t&&[1,b.w,0].includes(Math.abs(track[t]-track[t-1])))ctx.lineTo(x,y);else ctx.moveTo(x,y);
      }
      ctx.setLineDash([3,6]);ctx.lineWidth=2;ctx.strokeStyle=col+'80';ctx.stroke();ctx.setLineDash([]);
      actor(position(track,s.t),position(track,Math.max(0,s.t-1)),col,dt,s.t,j);
    });
    actor(s.p,prev,null,dt,s.t,0);
    for(let i=sparks.length-1;i>=0;i--){
      const part=sparks[i],u=Math.max(0,(t-part.t)/480);
      if(u>=1){sparks.splice(i,1);continue;}
      ctx.globalAlpha=1-u;
      box(part.x+part.dx*u,part.y+part.dy*u+24*u*u,4,4,part.color);
    }
    ctx.globalAlpha=1;
    if(s.hold){ctx.strokeStyle='#7affff';ctx.lineWidth=3;ctx.strokeRect(2,2,W-4,H-4);}
  }
  return {draw,point,burst};
}
