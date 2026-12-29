import {roads} from "./atlas.mjs"
import {towns,links} from './engine.mjs'
const terrain=new Image()
terrain.src=new URL('./terrain.webp',import.meta.url).href
// Illustrative map coordinates. Ownership is tracked per city.
const points=towns.map(t=>t.slice(2,4))
const colors=['#ae8168','#5783a7','#a55749','#96514b','#c4954c','#738858']
export function draw(canvas,g,city,pick){
 const ctx=canvas.getContext('2d'),zoom=canvas.parentElement.classList.contains('zoom')
 canvas.width=canvas.height=1000
 ctx.scale(2,2)
 const owner=i=>g.cities[i].owner
 const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
 function paint(){
  ctx.fillStyle='#192725';ctx.fillRect(0,0,500,500)
  if(terrain.naturalWidth){
   ctx.drawImage(terrain,0,0,500,500)
   canvas.dataset.terrain='ready'
  }
  ctx.fillStyle='#07151c55';ctx.fillRect(0,0,500,500)
  points.forEach(([x,y],i)=>{
   if(!towns[i][5]&&i!==city)return
   const tint=ctx.createRadialGradient(x,y,0,x,y,65)
   tint.addColorStop(0,colors[owner(i)]+'b0');tint.addColorStop(1,colors[owner(i)]+'00')
   ctx.fillStyle=tint;ctx.fillRect(x-65,y-65,130,130)
  })
  for(const [a,b] of links){
   ctx.strokeStyle=a===city||b===city?'#eacb84':owner(a)===owner(b)?'#e5dbc26b':'#e5dbc22b'
   ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(...points[a]);ctx.lineTo(...points[b]);ctx.stroke()
  }
  for(const op of g.ops){
   const dest=points[op.target]
   const origin=points[op.origin]
   const length=distance(dest,origin)
   ctx.save();ctx.translate(...origin);ctx.rotate(Math.atan2(dest[1]-origin[1],dest[0]-origin[0]))
   ctx.strokeStyle=ctx.fillStyle=op.from===g.player?'#ffda8c':'#ff8368'
   ctx.lineWidth=3;ctx.setLineDash(op.begin>g.time?[6,4]:[])
   ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(length-12,0);ctx.stroke()
   ctx.beginPath();ctx.moveTo(length-6,0);ctx.lineTo(length-17,-6);ctx.lineTo(length-17,6);ctx.fill()
   ctx.translate(length*.42,0);ctx.rotate(-Math.atan2(dest[1]-origin[1],dest[0]-origin[0]))
   ctx.fillStyle=op.from===g.player?'#354957':'#783e36';ctx.strokeStyle='#f4e3bc';ctx.lineWidth=1.5;ctx.setLineDash([])
   ctx.fillRect(-11,-7,22,14);ctx.strokeRect(-11,-7,22,14)
   ctx.beginPath();ctx.moveTo(-11,-7);ctx.lineTo(11,7);ctx.moveTo(-11,7);ctx.lineTo(11,-7);ctx.stroke();ctx.restore()
  }
  points.forEach(([x,y],i)=>{
   const mine=owner(i)===g.player
   ctx.save();ctx.translate(x,y);if(i!==city&&!towns[i][5])ctx.scale(zoom?.8:.55)
   ctx.strokeStyle='#191b19';ctx.lineWidth=2;ctx.fillStyle=mine?'#ffda81':'#eae4d7'
   ctx.beginPath()
   if(mine){ctx.rotate(Math.PI/4);ctx.rect(-5,-5,10,10);ctx.rotate(-Math.PI/4)}
   else ctx.arc(0,0,5,0,7)
   ctx.fill();ctx.stroke()
   if(i===city){ctx.strokeStyle='#ffdc8c';ctx.beginPath();ctx.arc(0,0,11,0,7);ctx.stroke()}
   if(i===city||towns[i][5]&&!zoom||zoom&&roads[city].includes(i)){
    const left=x>390||zoom&&x<points[city][0]&&x>65
    ctx.textAlign=left?'right':'left';ctx.textBaseline='middle'
    ctx.font='bold '+(zoom?7:17)+'px system-ui';ctx.lineWidth=4;ctx.lineJoin='round';ctx.strokeStyle='#131816'
    const label=[towns[i][0],left?-14:14,0]
    ctx.strokeText(...label);ctx.fillText(...label)
   }
   ctx.restore()
  })
 }
 canvas.onclick=e=>{
  const r=canvas.getBoundingClientRect(),p=[500*(e.clientX-r.left)/r.width,500*(e.clientY-r.top)/r.height]
  const ds=points.map(a=>distance(a,p)),min=Math.min(...ds)
  if(min<24)pick(ds.indexOf(min))
 }
 paint()
 if(zoom){
  const box=canvas.parentElement
  box.scrollLeft=points[city][0]*canvas.clientWidth/500-box.clientWidth/2
  box.scrollTop=points[city][1]*canvas.clientHeight/500-box.clientHeight/2
 }
 if(!terrain.complete)terrain.addEventListener('load',()=>{if(canvas.isConnected)paint()},{once:true})
}
