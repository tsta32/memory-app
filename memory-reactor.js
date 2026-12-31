// Only the illustration is painted. Text, progress and controls stay in the DOM.
(function(root){
'use strict';
const tau=2*Math.PI,top=-Math.PI/2;
function draw(c,n,t,progress,burst){
  const hot=n>=50,high=n>=100,peak=n>=200;
  const blue=peak?'#aa83ff':'#00efff',light=peak?'#e8dcff':'#c5ffff';
  const speed=peak?2.3:high?1.8:hot?1.4:1;
  const spin=t*speed;
  const end=top+(tau-.00001)*progress;
  function arc(r,w,color,a=top,b=top+tau){
    c.beginPath();c.arc(0,0,r,a,Math.min(b,a+tau-.00001));c.strokeStyle=color;c.lineWidth=w;c.stroke();
  }
  function stops(g,colors){
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  function glow(x,y,r,color,alpha){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,'transparent');
    c.save();c.globalAlpha*=alpha;c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);c.restore();
  }
  c.clearRect(-180,-126,360,252);
  glow(0,0,126,'#074175',.34);
  c.save();c.scale(1,.095);glow(0,1160,104,blue,.45);c.restore();
  for(let i=0;i<3;i++){
    c.save();c.beginPath();c.rect(-180,-126,360,252);c.arc(0,0,93,0,tau,true);c.clip("evenodd");c.beginPath();c.moveTo(-185,62-i*46);
    c.bezierCurveTo(-82,-90+i*48,46,142-i*70,185,-64+i*42);
    c.strokeStyle=['#208bcc77','#50dfff44','#367db955'][i];c.lineWidth=.7;c.stroke();c.restore();
  }

  // Flame tongues share a base but have independent curves and flicker.
  if(n>=10){
    const heat=Math.min(1,Math.log(n/10)/Math.log(20));
    const h=27+heat*101,w=14+heat*50,y=42+heat*23;
    c.save();c.beginPath();c.arc(0,0,83,0,tau);c.clip();
    glow(0,y-h*.35,h,'#ff5012',.32+heat*.34);
    c.globalCompositeOperation='lighter';
    for(let i=0;i<9;i++){
      const f=(i-4)/4,x=w*f*.74,phase=t*(2.4+i*.22)+i*7.7;
      const height=h*(1-.52*Math.abs(f))*(.91+.1*Math.sin(phase));
      const drift=Math.sin(phase)*w*.27,b=w*.35;
      const fill=stops(c.createLinearGradient(x,y-height,x,y+6),['#ff3a0900','#ff3609','#ff940f','#ffd666','#ff530400']);
      c.globalAlpha=(.11+.13*heat)*(1-.35*Math.abs(f));
      c.beginPath();c.moveTo(x-b,y);
      c.bezierCurveTo(x-b*1.4,y-height*.42,x+b*.95,y-height*.49,x+drift,y-height);
      c.bezierCurveTo(x+drift-b*.4,y-height*.62,x+b*1.6,y-height*.4,x+b,y);
      c.quadraticCurveTo(x,y+b*.55,x-b,y);c.fillStyle=fill;c.fill();
    }
    c.restore();
  }
  for(let i=0;i<90;i++){
    const a=top+tau*i/90;
    arc(i%5?90:88,i%5?3:7,i%5?'#bacfe4a0':'#e1f8ff',a,a+.009);
  }
  const glass=stops(c.createRadialGradient(0,0,94,0,0,111),
    ['#b8eaff','#395c84','#071628','#122f50','#548bb0','#d1f7ff','#173a59']);
  arc(102.5,17,glass);
  const sheen=stops(c.createLinearGradient(-70,-85,72,88),['#ffffffd0','#20476d10','#d6faff88','#081d33a0','#d3ffffc0']);
  arc(102.5,15,sheen);
  if(progress>0){
    c.save();
    c.shadowColor=blue;c.shadowBlur=hot?22:13;
    arc(102.5,13,blue,top,end);
    c.shadowBlur=0;
    arc(102.5,13,stops(c.createRadialGradient(0,0,96,0,0,109),
      ['#ffffff',blue,peak?'#6521ff':'#028bd0',blue,light]),top,end);
    c.beginPath();c.arc(0,0,109,top,end);c.arc(0,0,96,end,top,true);c.closePath();c.clip();
    c.globalCompositeOperation='lighter';
    for(let i=0;i<5;i++){
      c.beginPath();
      for(let k=0;k<=180;k++){
        const a=k*tau/180;
        const r=102+3*Math.sin(a*(i+3)-spin*2+i)+1.8*Math.sin(a*9-spin*3+i*4);
        c.lineTo(r*Math.cos(a),r*Math.sin(a));
      }
      c.lineWidth=i===0?1.5:.65;c.strokeStyle=hot?'#bfffffa0':'#afffff7a';c.stroke();
    }
    for(let i=0;i<3;i++){
      const a=top+((spin*.18+i/3)%1)*progress*tau;
      glow(102*Math.cos(a),102*Math.sin(a),13,light,.85);
    }
    c.restore();
    glow(102*Math.cos(end),102*Math.sin(end),12,light,.92);
  }
  for(const a of [-2.48,-1.24,.51,2.17]){
    arc(108,1.6,'#ffffffdc',a,a+.33);arc(104,.75,'#ffffffa8',a-.11,a+.14);
  }
  if(high){
    c.save();c.rotate(-.44+.08*Math.sin(t));c.scale(1,.37);
    // Keep the orbit outside the text area.
    for(const a of [0,Math.PI])arc(147,1.6,light,a-.84,a+.84);
    c.restore();
  }
  if(hot){
    for(let i=0;i<(peak?9:high?6:3);i++){
      const time=t*1.4+i*.67,frame=Math.floor(time);
      const strength=Math.max(0,Math.sin((time-frame)*tau));
      if(!strength)continue;
      c.save();c.globalAlpha=strength;c.rotate(i*2.4+frame*3.83);
      c.beginPath();c.moveTo(107,0);
      const len=(high?31:18)*strength;
      for(let k=1;k<=9;k++)c.lineTo(108+k*len/9,k*1.6+Math.sin(k*41+frame*17+i)*4);
      c.shadowColor=blue;c.shadowBlur=6;c.strokeStyle=light;c.lineWidth=1.2;c.stroke();
      for(let k=0;k<4;k++){
        const x=113+len*(time-frame)*1.6+k*2,y=16*Math.sin(i+frame+k*8);
        c.fillStyle=k%2?'#ffce95':light;c.fillRect(x,y,2+k,1);
      }
      c.restore();
    }
  }
  if(burst>0&&burst<1){
    for(let i=0;i<12;i++){
      const a=i*2.4+burst,r=104+48*(1-burst);
      glow(r*Math.cos(a),r*Math.sin(a),4,light,Math.sin(burst*Math.PI));
    }
  }
  if(burst>0&&n>=30&&progress>.96){c.save();c.globalAlpha=1-burst;arc(107+burst*40,2,light);c.restore();}
}
function mount(canvas){
  const c=canvas.getContext('2d');
  if(!c)return ()=>{};
  const scale=Math.min(2,root.devicePixelRatio||1);
  canvas.width=360*scale;canvas.height=252*scale;
  c.setTransform(scale,0,0,scale,canvas.width/2,canvas.height/2);
  const reduce=root.matchMedia('(prefers-reduced-motion: reduce)');
  let visible=false,id=0,last=-100,started=0,from=0,value=0,previous,key;
  function paint(ms){
    const p=reduce.matches?1:Math.min(1,(ms-started)/850);
    const target=Math.min(1,value/30);
    const progress=from+(target-from)*(1-(1-p)**3);
    draw(c,value,reduce.matches?0:ms/1000,progress,target>from?p:0);
  }
  function frame(ms){
    if(ms-last>=(value?40:1000)){paint(ms);last=ms;}
    id=root.requestAnimationFrame(frame);
  }
  function sync(){
    root.cancelAnimationFrame(id);
    if(!visible||document.hidden)return;
    paint(performance.now());
    if(!reduce.matches&&value)id=root.requestAnimationFrame(frame);
  }
  new IntersectionObserver(entries=>{visible=entries[entries.length-1].isIntersecting;sync();}).observe(canvas);
  document.addEventListener('visibilitychange',sync);
  reduce.addEventListener('change',sync);
  return (n,session)=>{
    if(n===previous&&key===session)return;
    from=Math.min(1,(key===session&&previous<n?previous:n)/30);
    started=performance.now();value=previous=n;key=session;sync();
  };
}
root.MemoryReactor={mount};
})(window);
