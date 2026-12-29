import {towns} from './engine.mjs'
const colors=['#947b54','#436680','#885548','#776340','#965f35','#526c52']
export function draw(canvas,g,selected,choose){
 const ctx=canvas.getContext('2d')
 canvas.width=840;canvas.height=680;ctx.scale(2,2)
 ctx.fillStyle='#162935';ctx.fillRect(0,0,420,340)
 const land=new Path2D('M 0 238 L 71 227 80 178 56 146 99 148 120 125 169 94 171 57 186 56 195 103 239 90 287 89 312 21 420 0 420 222 370 206 315 224 301 260 253 243 213 215 219 249 249 292 232 301 196 278 165 242 148 270 120 265 89 309 19 323 0 303 Z M 23 29 L 61 14 77 49 69 66 92 100 104 120 41 133 61 110 39 98 48 74 Z M 12 74 L 31 60 34 95 5 98 Z M 188 314 L 224 308 215 330 Z M 147 282 L 161 275 158 302 145 304 Z')
 ctx.save();ctx.clip(land)
 const pixels=ctx.createImageData(840,680),data=pixels.data
 const rgb=colors.map(s=>s.slice(1).match(/../g).map(x=>parseInt(x,16)))
 let seed=54
 for(let y=0;y<680;y++)for(let x=0;x<840;x++){
  const ax=x/2+3*Math.sin(y/19)+Math.sin(y/5),ay=y/2+3*Math.cos(x/26)+Math.cos(x/5)
  let first=Infinity,second=Infinity,k=0
  for(let j=0;j<towns.length;j++){
   const v=(ax-towns[j][2])**2+(ay-towns[j][3])**2
   if(v<first){second=first;first=v;k=j}else if(v<second)second=v
  }
  seed=(Math.imul(seed,1664525)+1013904223)>>>0
  const shade=(seed/4294967296-0.5)*23+5*Math.sin(ax/6+Math.cos(ay/8))+3*Math.sin(ay/3)
  const idx=(840*y+x)*4
  for(let j=0;j<3;j++)data[idx+j]=rgb[g.cities[k].owner][j]+shade+(second-first<115?44:0)
  data[idx+3]=255
 }
 const tile=document.createElement('canvas');tile.width=840;tile.height=680
 tile.getContext('2d').putImageData(pixels,0,0);ctx.drawImage(tile,0,0,420,340)
 ctx.restore();ctx.strokeStyle='#ccb99488';ctx.stroke(land)
 for(const op of g.ops){
  const [, ,x,y]=towns[op.target]
  ctx.strokeStyle='#ffc48b';ctx.setLineDash([4,3]);ctx.beginPath();ctx.arc(x,y,13,0,7);ctx.stroke()
 }
 ctx.setLineDash([]);ctx.textAlign='center';ctx.font='bold 12px system-ui'
 towns.forEach(([name,,x,y],i)=>{
  ctx.beginPath();ctx.arc(x,y,i===selected?7:4,0,7)
  ctx.fillStyle=g.cities[i].owner===g.player?'#ffd483':'#efe5d0';ctx.fill();ctx.strokeStyle='#211c17';ctx.stroke()
  ctx.lineWidth=3;ctx.strokeText(name,x,y-10);ctx.fillText(name,x,y-10);ctx.lineWidth=1
 })
 canvas.onclick=e=>{
  const r=canvas.getBoundingClientRect()
  const dist=towns.map(([,,x,y])=>Math.hypot((e.clientX-r.left)*420/r.width-x,(e.clientY-r.top)*340/r.height-y+4))
  if(Math.min(...dist)<32)choose(dist.indexOf(Math.min(...dist)))
 }
}
