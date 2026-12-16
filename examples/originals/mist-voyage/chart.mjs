import {ports,beacons,route} from './rules.mjs';

// Map coordinates are shared with the actual DOM buttons so labels remain tappable.
const colors=['#f1d190','#acd89c','#61a581','#23665e'];
const noise=n=>{const a=Math.sin(n*3123.231)*14219;return a-Math.floor(a);};
export function drawChart(box,s,selected,travel){
  const canvas=box.querySelector('canvas'),ctx=canvas.getContext('2d');
  const dots=[...box.querySelectorAll('[data-port]')];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let id=0,stamp=0,w,h,scale,points;
  const poly=(coords,col)=>{
    ctx.fillStyle=col;ctx.beginPath();
    for(const [x,y] of coords)ctx.lineTo(x,y);
    ctx.closePath();ctx.fill();
  };
  const rect=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
  function ellipse(x,y,a,b,color){
    ctx.beginPath();ctx.ellipse(x,y,a,b,0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
  }
  function stroke(a,b,c,n=1,dash=[]){
    ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=c;ctx.lineWidth=n;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);
  }
  function island(i,time){
    const [x,y]=points[i],p=s.map[i],visible=s.visited.includes(i),near=s.map[s.at].links.includes(i);
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
    const z=1+Math.cos(time+i)*.045;
    if(!visible&&!near)ctx.globalAlpha=.7;
    ellipse(1,6,32*z,16*z,'#e9ffdb57');ellipse(0,7,27,13,'#91dfc3');
    const ring=Array.from({length:14},(_,k)=>{
      const a=k*Math.PI/7,d=20+8*noise(i*167+k);
      return [Math.sin(a)*d,Math.cos(a)*d*.43+3];
    });
    poly(ring,colors[0]);
    poly(ring.map(([x,y])=>[x*.86,y*.82-2]),colors[1]);
    for(let n=0;n<5;n++){
      const xx=13*noise(n+i*17)-17,yy=4*n-12;
      poly([[xx-5,yy+3],[xx,yy-8],[xx+5,yy+3]],colors[2+n%2]);
      rect(xx-1,yy,1,6,colors[3]);
    }
    rect(5,7,5,10,'#874b38');rect(11,7,3,9,'#874b38');
    if(beacons.includes(i)){
      poly([[0,5],[5,-24],[11,-24],[16,5]],'#fff7ce');
      rect(3,-11,10,6,'#d85946');rect(2,-22,12,7,'#184552');rect(4,-22,8,5,s.lights.includes(i)?'#fff677':'#a4c9cf');
      poly([[0,-22],[8,-30],[16,-22]],'#b4402f');
      if(s.lights.includes(i)){ellipse(8,-20,16+3*z,16+3*z,'#fff8b56b');ellipse(8,-20,4,4,'#fff4a7');}
    }else{
      for(let j=0;j<3;j++){
        const u=9*j-5,v=j%2===0?2:-5;
        rect(u-5,v-9,10,10,'#ffedce');rect(u-1,v-4,3,5,'#723b29');
        poly([[u-7,v-9],[u,v-16],[u+7,v-9]],i%3===0?'#b64736':'#a86539');
      }
    }
    if(!visible&&!near){
      ellipse(-11,0,23,11,'#d8f1ecad');ellipse(11,-6,22,14,'#d9f0ecce');ellipse(-7,-12,13,12,'#d9f0ec9a');
    }
    ctx.restore();
  }
  function ship(x,y,t){
    ctx.save();ctx.translate(x,y+1.8*Math.sin(t*2));ctx.scale(scale,scale);ctx.rotate(Math.cos(t*2)*.065);
    ellipse(-1,8,23,4,'#edffebcc');rect(-2,-25,2,31,'#573824');
    poly([[-1,-25],[13,-22],[-1,-18]],'#da4533');
    poly([[-4,-19],[-19,0],[-4,0]],'#ffecb1');
    poly([[2,-19],[15,-2],[2,1]],'#fffcdf');
    poly([[-23,0],[21,0],[12,8],[-14,8]],'#253e51');
    rect(-17,2,32,2,'#cb6e32');
    if(s.ship===1)rect(-10,-5,16,5,'#bc7142');
    if(s.ship===3){rect(-14,-9,13,8,'#159981');ellipse(-7,-6,3,3,'#fff290');}
    if(s.ship===4)poly([[2,-19],[22,-13],[3,-7]],'#e49125');
    if(s.ship===2)poly([[3,-15],[10,-5],[3,-3]],'#e47443');
    ctx.restore();
  }
  function size(){
    const ratio=Math.min(devicePixelRatio||1,2);
    w=box.clientWidth;h=box.clientHeight;
    canvas.width=w*ratio;canvas.height=h*ratio;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    scale=Math.min(1.25,w/470,h/310);
    points=s.map.map((p,i)=>{
      const center=13+(i%4)*25;
      const x=w<430?(p.x+center)/2:p.x;
      return [w*.04+x*w*.0092,8+(h-21)*p.y*.0096];
    });
    dots.forEach((node,i)=>{
      node.style.left=points[i][0]+'px';node.style.top=points[i][1]+14*scale+'px';
    });
  }
  function weather(sky,t){
    const windy=sky===1||sky===3;
    if(sky===3)rect(0,0,w,h,'#1834526b');
    if(sky===1)rect(0,0,w,h,'#f9db7c18');
    for(let i=0;i<22;i++){
      const x=(noise(i+18)*(w+100)+t*(windy?52:14))%(w+100)-60;
      const y=noise(i+61)*h+Math.sin(i+t)*2;
      ctx.beginPath();
      for(let k=0;k<36;k+=2)ctx.lineTo(x+k,y+Math.sin(k*.38+t*3)*(windy?3:1.3));
      ctx.setLineDash([]);ctx.strokeStyle='#e0ffff74';ctx.lineWidth=1.4;ctx.stroke();
    }
    if(sky===2){
      for(let i=0;i<14;i++){
        const x=(noise(i+21)*(w+300)+t*13)%(w+300)-150,y=noise(i+50)*h;
        const fog=ctx.createRadialGradient(x,y,3,x,y,148);
        fog.addColorStop(0,'#f0fffca1');fog.addColorStop(1,'#ecffff00');
        ellipse(x,y,148,54,fog);
      }
    }
    if(sky===3)for(let i=0;i<110;i++){
      const x=(noise(i+55)*w+t*110)%w,y=(noise(i+91)*h+t*310)%h;
      stroke([x,y],[x-5,y-13],'#daf7ff94',1);
    }
  }
  function render(now){
    id=requestAnimationFrame(render);
    if(w===box.clientWidth&&h===box.clientHeight&&now-stamp<(travel?20:reduced?900:60))return;
    stamp=now;
    if(w!==box.clientWidth||h!==box.clientHeight)size();
    if(!w||!h)return;
    const t=reduced?0:now/1100;
    ctx.clearRect(0,0,w,h);
    for(let j=0;j<108;j++){
      const x=w*noise(j+195)+4*Math.sin(t+j),y=h*noise(67+j);
      stroke([x,y],[x+3+13*noise(j),y],'#e3ffea60',1);
    }
    weather(route(s,selected)?.sky??0,t);
    s.map.forEach((p,i)=>{
      for(const j of p.links)if(i<j){
        const dest=s.at===i?j:s.at===j?i:-1;
        const highlight=dest!==-1&&dest===selected;
        const col=highlight?'#ffda77':dest<0?'#23617b58':route(s,dest).sky===3?'#ff986c':'#e2fdee';
        if(highlight)stroke(points[i],points[j],'#85483988',6);
        stroke(points[i],points[j],col,highlight?3:dest<0?1:2,highlight?[]:[3,5]);
      }
    });
    points.forEach((_,i)=>island(i,t));
    const [x,y]=points[s.at];
    const [a,b]=points[selected]||points[s.at];
    const k=travel?Math.min(1,(now-travel)/720):0;
    if(travel){
      const cx=x+(a-x)*k+24*scale,cy=y+(b-y)*k-5*scale;
      for(let j=1;j<=9;j++){
        const r=Math.max(0,k-j*.022);
        ellipse(x+(a-x)*r+24*scale,y+(b-y)*r-4*scale,5+j,1.8+j*.3,'#effff953');
      }
      stroke([cx,cy],[cx-5,cy-2],'white');
    }
    ship(x+(a-x)*k+24*scale,y+(b-y)*k-10*scale-10*Math.sin(k*Math.PI),t);
    if(!travel) {
      ctx.save();ctx.translate(w-20,17);ctx.fillStyle='#f4ffef';ctx.textAlign='center';ctx.font='bold 10px Georgia';ctx.fillText('N',0,-6);
      poly([[-4,8],[0,-4],[4,8],[0,6]],'#f5edd8');ctx.restore();
    }
  }
  render(performance.now());
  return ()=>cancelAnimationFrame(id);
}
