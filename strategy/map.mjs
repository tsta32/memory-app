import {roads} from "./atlas.mjs"
import {towns,links,relation,fronts,itinerary} from './engine.mjs'
const terrain=new Image()
terrain.src=new URL('./terrain.webp',import.meta.url).href
// Illustrative map coordinates. Ownership is tracked per city.
const points=towns.map(t=>t.slice(2,4))
const colors=['#ae8168','#5783a7','#a55749','#96514b','#c4954c','#738858']
// Only arrived brigades occupy a base. Incoming troops are shown separately.
export function stations(g){
 const rows=towns.map(()=>[])
 for(const [nation,c] of g.countries.entries()){
  if(nation!==g.player&&relation(g,g.player,nation)?.state!==2)continue
  c.theaters.forEach(({base,seen},f)=>{
   if(nation!==g.player){
    if(seen>=0)rows[seen].push({nation,f,here:[true],incoming:0})
    return
   }
   const units=c.units.filter(u=>u.front===f)
   const here=units.filter(u=>u.arrival<=g.time)
   if(units.length)rows[base].push({nation,f,here,incoming:units.length-here.length})
  })
 }
 return rows
}
// Schematic zones of control, bounded to the vicinity of each scenario city.
// Bisect neighboring points so a captured city changes just its own sector.
const sectors=points.map(([x,y])=>{
 let poly=Array.from({length:12},(_,k)=>[x+26*Math.cos(k*Math.PI/6),y+26*Math.sin(k*Math.PI/6)])
 for(const [u,v] of points){
  if((x===u&&y===v)||Math.hypot(u-x,v-y)>52)continue
  const side=([a,b])=>(a-(x+u)/2)*(u-x)+(b-(y+v)/2)*(v-y)
  const next=[]
  poly.forEach((a,k)=>{
   const b=poly[(k+1)%poly.length],m=side(a),n=side(b)
   if(m<=0)next.push(a)
   if((m>0)!==(n>0))next.push(a.map((z,j)=>z+(b[j]-z)*m/(m-n)))
  })
  poly=next
 }
 return poly
})
export function draw(canvas,g,city,pick,rows,political=true){
 const hits=[]
 const ctx=canvas.getContext('2d'),zoom=canvas.parentElement.classList.contains('zoom')
 canvas.width=canvas.height=zoom?2600:1000
 const scale=canvas.width/500
 ctx.scale(scale,scale)
 const owner=i=>g.cities[i].owner
 const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
 function paint(){
  hits.length=0
  ctx.fillStyle='#192725';ctx.fillRect(0,0,500,500)
  if(terrain.naturalWidth){
   ctx.drawImage(terrain,0,0,500,500)
   canvas.dataset.terrain='ready'
  }
  ctx.fillStyle='#07151c55';ctx.fillRect(0,0,500,500)
  if(political){
   ctx.fillStyle='#07141656';ctx.fillRect(0,0,500,500)
   sectors.forEach((poly,i)=>{
    ctx.beginPath();ctx.moveTo(...poly[0])
    for(const p of poly.slice(1))ctx.lineTo(...p)
    ctx.closePath()
    ctx.fillStyle=colors[owner(i)]+(city===i?'ea':'a8');ctx.fill()
    ctx.lineWidth=zoom?.4:.8;ctx.strokeStyle='#201c1690';ctx.stroke()
   })
   for(let k=0;k<sectors.length;k++){
    const poly=sectors[k]
    poly.forEach(([x,y],j)=>{
     const [a,b]=poly[(j+1)%poly.length],mx=(x+a)/2,my=(y+b)/2
     const d=Math.hypot(mx-points[k][0],my-points[k][1])
     if(points.some(([u,v],i)=>i!==k&&owner(i)===owner(k)&&Math.abs(Math.hypot(mx-u,my-v)-d)<.01))return
     ctx.strokeStyle='#e9dcb39c';ctx.lineWidth=zoom?.65:1.25
     ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke()
    })
   }
  }
  for(const [a,b] of links){
   ctx.strokeStyle=a===city||b===city?'#eacb84':owner(a)===owner(b)?'#e5dbc26b':'#e5dbc22b'
   ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(...points[a]);ctx.lineTo(...points[b]);ctx.stroke()
  }
  for(const t of g.countries[g.player].theaters){
   if(t.goal<0)continue
   const route=itinerary(g,g.player,t.base,[t.goal])
   if(!route)continue
   ctx.save();ctx.setLineDash([4,3]);ctx.strokeStyle='#96dafa';ctx.lineWidth=zoom?1:2.5
   ctx.beginPath();ctx.moveTo(...points[t.base])
   for(const id of route.path.slice(1))ctx.lineTo(...points[id])
   ctx.stroke();ctx.restore()
  }
  for(const op of g.ops){
   if(op.from!==g.player&&op.enemy!==g.player)continue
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
  const size=zoom?5:16
  const priority=i=>i===city?5:rows[i].length?4:roads[city].includes(i)?3:towns[i][5]?2:owner(i)===g.player?1:0
  const order=points.map((_,i)=>i).sort((a,b)=>priority(b)-priority(a))
  const dots=points.map(([x,y],i)=>{
   const r=(i===city?0.43:towns[i][5]?.33:.23)*size
   const mine=owner(i)===g.player
   ctx.save();ctx.translate(x,y)
   ctx.strokeStyle='#121713';ctx.lineWidth=size*.12
   ctx.fillStyle=mine?'#ffda81':relation(g,g.player,owner(i))?.state===2?'#ff947c':'#eee9d9'
   ctx.beginPath()
   if(mine){ctx.rotate(Math.PI/4);ctx.rect(-r,-r,2*r,2*r)}
   else ctx.arc(0,0,r,0,Math.PI*2)
   ctx.fill();ctx.stroke();ctx.restore()
   if(i===city){ctx.strokeStyle='#ffe49b';ctx.lineWidth=size*.13;ctx.beginPath();ctx.arc(x,y,size*.74,0,7);ctx.stroke()}
   return [x-r,y-r,x+r,y+r]
  })
  const overlaps=([l,t,r,b],[x,y,u,v])=>r>x&&l<u&&b>y&&t<v
  const occupied=zoom?[]:[[392,0,500,80],[0,0,115,80]]
  for(const i of order){
   const [x,y]=points[i],group=rows[i]
   if(!zoom&&!group.length&&i!==city&&!towns[i][5])continue
   const friendly=group.some(a=>a.nation===g.player)
   const ink=friendly?'#b9e4ff':'#ffb2a2'
   const name=towns[i][0]
   const code=group.map(a=>(a.here.length?'':'→')+(a.f===2?'예비':fronts[a.f].replace(/제|군단/g,''))).join('·')
   ctx.font='bold '+size+'px system-ui'
   const badge=code?ctx.measureText(code).width+size*1.94:0
   const w=ctx.measureText(name).width+size*.68+badge,h=size*1.52
   let rect
   // Place important labels first, leaving nearby cities tappable.
   for(let step=0;step<((group.length||i===city)?14:2)&&!rect;step++){
    for(const dy of step?[step,-step]:[0]){
     for(const dx of [size*.84,-w-size*.84,...(step?[-w/2]:[]),...(step>=3?[step*size,-w-step*size]:[])]){
      const l=x+dx,t=y-h/2+dy*(h+size*.12),box=[l,t,l+w,t+h]
      if(l<1||t<1||l+w>499||t+h>499||occupied.some(b=>overlaps(box,b)))continue
      if(dots.some(b=>overlaps(box,b)))continue
      rect=box;break
     }
     if(rect)break
    }
   }
   if(!rect&&(group.length||i===city)){
    // In a dense front place the counter in the nearest free margin.
    let best=Infinity
    for(let t=2;t+h<500;t+=h/2)for(let l=2;l+w<500;l+=size){
     const dist=Math.hypot(x-l-w/2,y-t-h/2)
     if(dist>=best)continue
     const box=[l,t,l+w,t+h]
     if(occupied.some(b=>overlaps(box,b))||dots.some(b=>overlaps(box,b)))continue
     rect=box;best=dist
    }
   }
   if(!rect)continue
   const [l,t]=rect
   occupied.push(rect);hits.push({rect,i})
   ctx.lineWidth=size*.075;ctx.strokeStyle=group.length?ink:'#e3d9b5'
   ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(Math.max(l,Math.min(x,l+w)),t+h/2);ctx.stroke()
   ctx.fillStyle=group.length?'#10191af5':'#111916be';ctx.fillRect(l,t,w,h)
   if(code){
    ctx.fillStyle=friendly?'#234e6a':'#803b35';ctx.fillRect(l,t,badge,h)
    ctx.strokeRect(l,t,w,h)
    const a=l+size*.25,b=t+size*.4,r=a+size*.96,d=b+size*.7
    ctx.strokeStyle=ink;ctx.lineWidth=size*.09;ctx.strokeRect(a,b,r-a,d-b)
    ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(r,d);ctx.moveTo(a,d);ctx.lineTo(r,b);ctx.stroke()
   }
   ctx.textAlign='center';ctx.textBaseline='middle'
   ctx.fillStyle=ink;if(code)ctx.fillText(code,l+badge/2+size*.61,t+h/2)
   ctx.fillStyle=i===city?'#ffdc80':'#fff6df'
   ctx.fillText(name,l+(badge+w)/2,t+h/2)
  }
  canvas.dataset.counters=String(hits.filter(h=>rows[h.i].length).length)
 }
 canvas.onclick=e=>{
  const r=canvas.getBoundingClientRect(),p=[500*(e.clientX-r.left)/r.width,500*(e.clientY-r.top)/r.height]
  const hit=hits.find(({rect:[l,t,u,b]})=>p[0]>=l&&p[0]<=u&&p[1]>=t&&p[1]<=b)
  if(hit)return pick(hit.i)
  const ds=points.map(a=>distance(a,p)),min=Math.min(...ds)
  if(min<(zoom?9:22))pick(ds.indexOf(min))
 }
 paint()
 if(zoom){
  const box=canvas.parentElement
  box.scrollLeft=points[city][0]*canvas.clientWidth/500-box.clientWidth/2
  box.scrollTop=points[city][1]*canvas.clientHeight/500-box.clientHeight/2
 }
 if(!terrain.complete)terrain.addEventListener('load',()=>{if(canvas.isConnected)paint()},{once:true})
}
