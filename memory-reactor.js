// Only the illustration is painted. Text, progress and controls stay in the DOM.
(function(root){
'use strict';
const tau=2*Math.PI,top=-Math.PI/2;
function draw(c,t,progress){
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
  c.save();
  c.beginPath();c.rect(-180,-126,360,252);c.moveTo(103,0);c.arc(0,0,103,0,tau);c.clip('evenodd');
  for(let i=0;i<2;i++){
    c.beginPath();c.moveTo(-185,30-i*78);
    c.bezierCurveTo(-82,-55-i*50,48,120-i*51,185,-84+i*97);
    c.strokeStyle=i?'#208bcc66':'#40cfff96';c.lineWidth=.8;c.stroke();
  }
  c.restore();
  for(let i=0;i<60;i++){
    const a=top+tau*i/60;
    arc(i%5?90:89,i%5?5:8,i%5?'#bacfe49a':'#e1f8ff',a,a+.011);
  }
  arc(103,12,'#102d48');
  arc(109,.8,'#456b8a');
  if(!progress)return;
  c.save();
  c.shadowColor='#00ceff';c.shadowBlur=16;
  arc(103,13,'#00daff',top,end);
  c.shadowBlur=0;
  arc(103,13,stops(c.createRadialGradient(0,0,96.5,0,0,109.5),
    ['#efffff','#06cefa','#22eeff','#00bef9','#d5ffff']),top,end);
  c.beginPath();c.arc(0,0,110,top,end);c.arc(0,0,96,end,top,true);c.closePath();c.clip();
  c.globalCompositeOperation='lighter';
  for(let i=0;i<2;i++){
    c.beginPath();
    for(let k=0;k<=120;k++){
      const a=k*tau/120,r=103+2*Math.sin(a*3-t*1.7+i*3);
      c.lineTo(r*Math.cos(a),r*Math.sin(a));
    }
    c.strokeStyle='#d6ffff5c';c.lineWidth=.9;c.stroke();
    const a=top+((t*.14+i/2)%1)*progress*tau;
    glow(103*Math.cos(a),103*Math.sin(a),19,'#c5ffff',.62);
  }
  c.restore();
  for(const a of [top,end])arc(103,14,'#edffff',a-.005,a+.005);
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
    draw(c,reduce.matches?0:ms/1000,progress);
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
