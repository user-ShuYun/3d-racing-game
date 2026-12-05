import type { TrackDefinition } from '../track/tracks'

export type ReflectionCourse = TrackDefinition['id']
type NightOrIce = Exclude<ReflectionCourse,'coast'>
type Stops = readonly (readonly [number,string])[]
const panoramas:Record<NightOrIce,Stops> = {
  city:[[0,'#2c3452'],[.23,'#35415e'],[.44,'#677088'],[.51,'#856e93'],[.62,'#28364c'],[1,'#242634']],
  mountain:[[0,'#1a263d'],[.21,'#283850'],[.42,'#536077'],[.52,'#808696'],[.64,'#363c4a'],[1,'#222934']],
  glacier:[[0,'#649ab9'],[.28,'#95bdd4'],[.48,'#e1ebec'],[.56,'#b4c4cc'],[.7,'#c8d4d9'],[1,'#91a8b5']],
}
const windows:Record<NightOrIce,Stops> = {
  city:[[0,'#68768f'],[.36,'#7885a4'],[.72,'#9192ae'],[1,'#445971']],
  mountain:[[0,'#4f6381'],[.4,'#7586a0'],[.76,'#929baa'],[1,'#4e5c70']],
  glacier:[[0,'#739bb4'],[.38,'#9fbacf'],[.82,'#dce6e9'],[1,'#95abb9']],
}

function canvas(){
  const image=document.createElement('canvas')
  image.width=256
  image.height=128
  return image
}
function gradient(c:CanvasRenderingContext2D,stops:Stops,tilt=0){
  const g=c.createLinearGradient(0,0,tilt,128)
  for(const [at,color] of stops)g.addColorStop(at,color)
  c.fillStyle=g
  c.fillRect(0,0,256,128)
}

function cityscape(c:CanvasRenderingContext2D){
  const signs=['#80edff','#ed96ec','#9cb8ff','#ffcd99']
  let x=-3
  for(let i=0;x<258;i++){
    const w=7+(i*19)%16
    const top=29+(i*13+7)%31
    c.fillStyle=i%2?'#34354a':'#323d53'
    c.fillRect(x,top,w,70-top)
    c.fillStyle=signs[i%signs.length]
    c.globalAlpha=.85
    c.fillRect(x+1,top+1,1,66-top)
    c.fillRect(x+1,top,w-2,1)
    for(let y=top+4;y<65;y+=4){
      for(let j=3;j<w-2;j+=4){
        if((i+y+j)%4!==1)c.fillRect(x+j,y,2,1)
      }
    }
    c.globalAlpha=1
    x+=w+1
  }
  // Broad signs remain legible after the roughness prefilter on paint and alloy.
  for(const [x,y,w,h,color] of [[23,42,17,5,'#68e8ff'],[78,35,9,22,'#f19eea'],
    [139,44,28,5,'#89f2ff'],[211,38,15,12,'#ddb1ff']] as const){
    c.fillStyle=color
    c.fillRect(x,y,w,h)
    c.globalAlpha=.28
    c.fillRect(x+1,74,w*.8,2+h*.35)
    c.globalAlpha=1
  }
}

function relief(c:CanvasRenderingContext2D,ice:boolean,ground:number,height:number){
  // Periodic ridges meet at the horizontal wrap of the equirectangular panorama.
  for(let layer=0;layer<2;layer++){
    const points:{x:number;y:number}[]=[]
    for(let x=0;x<=256;x+=8){
      const a=x/256*Math.PI*2
      const peak=Math.abs(Math.sin(3*a+.2+layer)*Math.cos(2*a-.57))*.72+
        .28*Math.abs(Math.sin(5*a+layer))
      points.push({x,y:ground+layer*6-height*peak})
    }
    c.beginPath()
    c.moveTo(0,ground+14)
    for(const p of points)c.lineTo(p.x,p.y)
    c.lineTo(256,ground+14)
    c.closePath()
    c.fillStyle=ice?(layer?'#b5c7d1':'#dce4e7'):(layer?'#354354':'#536278')
    c.fill()
    if(!ice)continue
    for(let i=1;i<points.length-1;i++){
      const a=points[i-1],b=points[i],d=points[i+1]
      if(b.y>a.y||b.y>=d.y)continue
      c.fillStyle='#f0f2ef'
      c.beginPath()
      c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.lineTo(d.x,d.y)
      c.lineTo(b.x+2,b.y+5);c.closePath();c.fill()
    }
  }
}

/** Generated once per course change. Normal-based reflections move with the viewing angle. */
export function themeReflectionImages(id:NightOrIce){
  const sky=canvas(),glass=canvas()
  const c=sky.getContext('2d')!,g=glass.getContext('2d')!
  gradient(c,panoramas[id])
  gradient(g,windows[id],37)
  if(id==='city'){
    cityscape(c)
    // The windshield's tint carries faint reflected sign bands. Stronger moving
    // highlights come from the panoramic environment and the surface normals.
    const band=g.createLinearGradient(20,110,188,27)
    band.addColorStop(0,'rgba(69,221,233,0)')
    band.addColorStop(.24,'rgba(73,219,246,.28)')
    band.addColorStop(.32,'rgba(75,220,244,.02)')
    band.addColorStop(.77,'rgba(216,118,232,.04)')
    band.addColorStop(.89,'rgba(233,145,234,.32)')
    band.addColorStop(1,'rgba(233,145,234,0)')
    g.fillStyle=band;g.fillRect(0,0,256,128)
    g.fillStyle='rgba(45,57,80,.39)'
    for(let i=0;i<22;i++)g.fillRect(i*12,113-((i*7)%14),11,29)
  }else{
    const ice=id==='glacier'
    const moon=c.createRadialGradient(101,41,1,101,41,ice?17:11)
    moon.addColorStop(0,ice?'#ffffed':'#e3edff')
    moon.addColorStop(.24,ice?'#fff8e7':'#c6dcfb')
    moon.addColorStop(1,'rgba(173,194,220,0)')
    c.fillStyle=moon;c.fillRect(82,22,38,38)
    relief(c,ice,64,ice?23:15)
    g.globalAlpha=ice?.64:.43
    relief(g,ice,120,ice?25:14)
    g.globalAlpha=1
    if(!ice){
      c.fillStyle='#deba89'
      for(let i=0;i<21;i++)c.fillRect((i*37)%256,64+(i*3)%5,1+(i%2),1)
    }
  }
  return {sky,glass}
}
