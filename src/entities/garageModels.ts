import * as THREE from 'three'
import { Bodywork, type Point } from './Bodywork'

export const CAR_MODELS = [
  { id:'gt', name:'经典 GT', english:'RETRO GT' },
  { id:'muscle', name:'街头肌肉车', english:'V8 FASTBACK' },
  { id:'rally', name:'装甲越野车', english:'RAID 4×4' },
  { id:'formula', name:'方程式', english:'FORMULA R' },
] as const
export type CarModel = typeof CAR_MODELS[number]['id']
export type Surfaces = {
  paint:THREE.Material; trim:THREE.Material; metal:THREE.Material
  glass:THREE.Material; lamps:THREE.Material; brake:THREE.Material
}
export const dimensions = {
  gt:     { axles:[-1.39,1.36], radius:[.358,.358], x:.886, width:[1,1], eye:[.53,1.12], focus:.81, exhaustY:.321 },
  muscle: { axles:[-1.39,1.35], radius:[.384,.377], x:.88, width:[1.10,1.04], eye:[.62,1.28], focus:.88, exhaustY:.31 },
  rally:  { axles:[-1.31,1.37], radius:[.466,.466], x:.857, width:[1.23,1.23], eye:[.87,1.55], focus:1.02, exhaustY:.45 },
  formula:{ axles:[-1.46,1.46], radius:[.374,.335], x:.835, width:[1.56,1.24], eye:[.54,.87], focus:.64, exhaustY:.29 },
}
const dark=0x292a32, graphite=0x44444b, silver=0xc4beb4, amber=0xffb667
const lerp=THREE.MathUtils.lerp

/** A succession of chamfered body sections, with true openings for both axles. */
function roadHull(body:Bodywork,m:Surfaces,model:'muscle'|'rally',sections:number[][],sill:number){
  const spec=dimensions[model]
  const profile=(z:number)=>{
    const i=sections.findIndex(row=>row[0]>=z)
    if(i<=0)return sections[i===0?0:sections.length-1].slice(1)
    const a=sections[i-1],b=sections[i],t=(z-a[0])/(b[0]-a[0])
    return [lerp(a[1],b[1],t),lerp(a[2],b[2],t)]
  }
  const stations=new Set(sections.map(p=>p[0]))
  for(const [i,s] of spec.axles.entries()){
    const r=spec.radius[i]+.066
    for(let j=0;j<=14;j++)stations.add(s+r*Math.cos(j*Math.PI/14))
    stations.add(s-r-.035);stations.add(s+r+.035)
  }
  const base=(z:number)=>{
    let y=sill
    for(const [i,s] of spec.axles.entries()){
      const r=spec.radius[i]+.066,dx=Math.abs(z-s)
      if(dx<=r)y=Math.max(y,spec.radius[i]+Math.sqrt(r*r-dx*dx))
      else if(dx<r+.035)y=Math.max(y,lerp(spec.radius[i],sill,(dx-r)/.035))
    }
    return y
  }
  const cut=[...stations].sort((a,b)=>a-b)
  const section=(s:number,z:number):Point[]=>{
    const [w,y]=profile(z),bottom=base(z),crease=Math.max(bottom+.065,y-.105)
    return [[0,y+.018,z],[w*.77*s,y+.018,z],[w*.942*s,y,z],
      [w*s,crease,z],[w*.975*s,bottom,z],[w*.85*s,bottom+.008,z]]
  }
  for(const side of [-1,1]){
    for(let i=1;i<cut.length;i++){
      const a=section(side,cut[i-1]),b=section(side,cut[i])
      for(let j=0;j<5;j++)body.quad(a[j],a[j+1],b[j+1],b[j],j===4?m.trim:m.paint,j===4?dark:0xffffff)
    }
  }
  for(const z of [cut[0],cut[cut.length-1]]){
    const [w,y]=profile(z)
    body.quad([-w*.955,y-.016,z],[w*.955,y-.016,z],[w*.93,sill,z],[-w*.93,sill,z],m.paint)
  }
  body.box([0,sill+.05,0],[1.57,.135,cut[cut.length-1]-cut[0]-.19],m.trim,dark)
}

/** Join rectangular/chamfered rings around the longitudinal axis of a vehicle component. */
function pod(body:Bodywork,m:THREE.Material,sections:number[][],tint=0xffffff,x=0){
  const ring=([z,w,low,high]:number[]):Point[]=>[
    [x-w*.79,high,z],[x+w*.79,high,z],[x+w,lerp(low,high,.76),z],
    [x+w*.94,low,z],[x-w*.94,low,z],[x-w,lerp(low,high,.76),z],
  ]
  let previous=ring(sections[0])
  const cap=(r:Point[])=>{for(let j=1;j<r.length-1;j++)body.triangle(r[0],r[j],r[j+1],m,tint)}
  cap(previous)
  for(let i=1;i<sections.length;i++){
    const current=ring(sections[i])
    for(let j=0;j<6;j++){const k=(j+1)%6;body.quad(previous[j],previous[k],current[k],current[j],m,tint)}
    previous=current
  }
  cap(previous)
}

function disc(body:Bodywork,center:Point,r:number,depth:number,m:THREE.Material,tint:number,segments=16){
  const [x,y,z]=center
  const pt=(a:number,d:number):Point=>[x+Math.cos(a)*r,y+Math.sin(a)*r,z+d]
  for(let j=0;j<segments;j++){
    const a=j*2*Math.PI/segments,b=(j+1)*2*Math.PI/segments
    body.triangle([x,y,z],pt(a,0),pt(b,0),m,tint)
    body.quad(pt(a,0),pt(b,0),pt(b,-depth),pt(a,-depth),m,tint)
  }
}

function muscle(body:Bodywork,m:Surfaces){
  roadHull(body,m,'muscle',[[-2.24,.89,.83],[-2.06,.99,.92],[-1.41,1.015,.953],
    [-.79,.966,.922],[.44,.948,.922],[1.35,.985,.937],[1.88,.969,.867],[2.22,.925,.793]],.245)
  // Set-back fastback greenhouse and its large rear window.
  const roofFront:Point[]=[[-.635,1.405,-.19],[.635,1.405,-.19]]
  body.quad([-.819,.957,.497],[.819,.957,.497],roofFront[1],roofFront[0],m.glass,0x8f9aab)
  body.quad(roofFront[0],roofFront[1],[.645,1.382,-.82],[-.645,1.382,-.82],m.paint)
  body.quad([-.632,1.371,-.813],[.632,1.371,-.813],[.77,.975,-1.53],[-.77,.975,-1.53],m.glass,0x79828e)
  for(const side of [-1,1]){
    const P=(x:number,y:number,z:number):Point=>[side*x,y,z]
    const a=P(.819,.955,.497),b=P(.635,1.405,-.19),c=P(.645,1.382,-.82),d=P(.843,.955,-1.29)
    body.quad(a,b,c,d,m.glass,0x677487)
    body.beam(a,b,.055,m.metal,silver);body.beam(b,c,.034,m.metal,silver)
    body.beam(a,d,.025,m.metal,silver);body.beam(P(.65,1.394,-.55),P(.842,.954,-.62),.039,m.trim,dark)
    body.triangle(c,d,P(.876,.94,-1.69),m.paint);body.beam(c,P(.792,.957,-1.54),.083,m.paint)
    body.box(P(1.004,.991,.267),[.15,.079,.132],m.metal,silver)
    body.beam(P(.895,.94,.30),P(.991,1.0,.27),.026,m.metal,silver)
    body.beam(P(.974,.819,.45),P(.976,.414,.51),.013,m.trim,graphite)
    body.beam(P(.978,.413,.51),P(.98,.405,-.694),.015,m.trim,graphite)
    body.beam(P(.98,.405,-.694),P(.982,.824,-.70),.013,m.trim,graphite)
    body.box(P(.982,.816,-.57),[.04,.029,.15],m.metal,silver)
    body.box(P(.978,.35,-.008),[.067,.063,1.68],m.metal,silver)
    for(let i=0;i<3;i++)body.beam(P(.99,.75,-.77-i*.056),P(.996,.62,-.84-i*.056),.017,m.trim,graphite)
    // Painted black twin stripes wrap from bonnet to cowl, roof and deck lid.
    const stripe=(z1:number,y1:number,z2:number,y2:number)=>{
      body.quad(P(.022,y1,z1),P(.214,y1,z1),P(.214,y2,z2),P(.022,y2,z2),m.trim,0x35363c)
    }
    stripe(.5,.942,1.35,.957);stripe(1.35,.957,1.88,.887);stripe(1.88,.887,2.215,.815)
    stripe(-.195,1.410,-.815,1.387);stripe(-1.59,.964,-2.052,.943)
    for(const x of [.62,.816]){
      disc(body,P(x,.62,2.236),.106,.032,m.metal,silver)
      disc(body,P(x,.62,2.244),.084,.011,m.lamps,0xffe6b5)
    }
    body.box(P(.739,.355,2.251),[.23,.046,.016],m.lamps,amber)
    body.box(P(.708,.68,-2.25),[.325,.18,.026],m.trim,dark)
    for(let i=0;i<3;i++)body.box(P(.615+i*.093,.681,-2.272),[.056,.132,.016],m.brake)
    body.box(P(.68,.306,-2.231),[.20,.082,.09],m.metal,silver)
  }
  body.box([0,.623,2.219],[1.815,.263,.023],m.trim,dark)
  for(let i=0;i<5;i++)body.box([0,.544+i*.038,2.241],[.974,.011,.017],m.metal,0x85848a)
  body.box([0,.421,2.228],[1.866,.063,.096],m.metal,silver)
  body.box([0,.282,2.17],[1.799,.069,.18],m.trim,dark)
  // Raised bonnet scoop with a recessed forward-facing intake.
  pod(body,m.trim,[[.69,.247,.93,.972],[1.05,.276,.946,1.051],[1.222,.237,.946,1.049]],graphite)
  body.box([0,1.007,1.224],[.367,.05,.016],m.trim,0x1d2026)
  body.box([0,.424,-2.215],[1.849,.067,.107],m.metal,silver)
  body.box([0,.91,-2.085],[1.747,.069,.158],m.trim,graphite)
  body.box([0,.621,-2.248],[.388,.109,.021],m.trim,dark)
  body.box([0,.621,-2.261],[.291,.073,.011],m.metal,0xb5ada1)
}

function rally(body:Bodywork,m:Surfaces){
  roadHull(body,m,'rally',[[-2.17,.88,1.109],[-1.96,.95,1.166],[-1.31,.953,1.173],
    [-.65,.916,1.168],[.54,.916,1.177],[1.35,.945,1.111],[1.95,.904,1.065],[2.1,.839,.986]],.454)
  // Upright cab, external protective cage and open rear load deck.
  const lf:Point=[-.77,1.208,.75],rf:Point=[.77,1.208,.75],lt:Point=[-.698,1.766,.442],rt:Point=[.698,1.766,.442]
  body.quad(lf,rf,rt,lt,m.glass,0x818b97)
  body.box([0,1.806,-.078],[1.525,.122,1.22],m.paint)
  body.quad([-.74,1.732,-.673],[.74,1.732,-.673],[.791,1.179,-.758],[-.791,1.179,-.758],m.glass,0x596474)
  for(const side of [-1,1]){
    const P=(x:number,y:number,z:number):Point=>[side*x,y,z]
    const a=P(.775,1.208,.75),b=P(.697,1.766,.442),c=P(.728,1.739,-.667),d=P(.79,1.185,-.759)
    body.quad(a,b,c,d,m.glass,0x586777)
    body.beam(a,b,.086,m.trim,graphite);body.beam(c,d,.106,m.paint)
    body.beam(P(.78,1.21,-.20),P(.72,1.761,-.17),.076,m.paint)
    body.beam(a,d,.08,m.trim,graphite)
    body.box(P(.926,.937,-.16),[.045,.326,1.08],m.trim,0x596067)
    body.quad(P(.955,.85,.39),P(.955,1.061,.36),P(.956,1.06,-.65),P(.955,.798,-.57),m.paint)
    body.box(P(.966,1.052,-.5),[.04,.042,.15],m.trim,dark)
    for(const z of [-.522,.289])for(const y of [.855,1.029]){
      body.box(P(.961,y,z),[.018,.023,.023],m.metal,silver)
    }
    for(let i=0;i<3;i++)body.beam(P(.946,.847,.741+i*.074),P(.946,.958,.786+i*.074),.026,m.trim,dark)
    body.beam(P(.884,1.231,.489),P(1.008,1.346,.42),.037,m.trim,graphite)
    body.box(P(1.014,1.356,.394),[.135,.159,.117],m.trim,dark)
    body.beam(P(.846,1.133,-2.05),P(.806,1.721,-.669),.083,m.trim,graphite)
    body.beam(P(.868,1.194,-1.82),P(.782,1.695,-.72),.037,m.metal,0x958d80)
    body.beam(P(.901,1.238,-1.911),P(.901,1.238,-.775),.075,m.trim,graphite)
    body.box(P(.986,.521,.017),[.111,.073,1.527],m.trim,graphite)
    // Polygonal fender extensions span the large articulated tyres.
    for(const axle of dimensions.rally.axles){
      for(let j=0;j<8;j++){
        const a0=j*Math.PI/8,a1=(j+1)*Math.PI/8
        const f=(r:number,a:number):Point=>P(.987,.466+Math.sin(a)*r,axle+Math.cos(a)*r)
        body.quad(f(.525,a0),f(.506,a1),f(.604,a1),f(.604,a0),m.trim,graphite)
        body.beam(f(.592,a0),f(.592,a1),.043,m.trim,dark)
      }
    }
    body.box(P(.718,.873,2.109),[.246,.162,.045],m.trim,dark)
    body.box(P(.718,.879,2.138),[.188,.10,.015],m.lamps,0xffe9bf)
    body.box(P(.787,.709,-2.182),[.167,.255,.023],m.brake)
    body.box(P(.713,.513,-2.184),[.225,.066,.083],m.metal,silver)
    body.beam(P(.754,1.885,-.62),P(.754,1.885,.49),.055,m.trim,graphite)
    for(const z of [-.51,.39])body.beam(P(.706,1.811,z),P(.754,1.887,z),.035,m.trim,dark)
  }
  body.box([0,.848,2.107],[1.138,.257,.04],m.trim,dark)
  for(let i=-4;i<=4;i++)body.box([i*.11,.85,2.133],[.039,.189,.028],m.metal,0x827e77)
  body.box([0,.55,2.135],[1.914,.186,.211],m.trim,graphite)
  body.box([0,.649,2.252],[.49,.114,.046],m.metal,0xa7a096)
  body.beam([-.57,.611,2.233],[-.47,.901,2.226],.049,m.trim,dark)
  body.beam([-.47,.901,2.226],[.47,.901,2.226],.049,m.trim,dark)
  body.beam([.47,.901,2.226],[.57,.611,2.233],.049,m.trim,dark)
  body.box([0,.616,-2.165],[1.862,.127,.159],m.trim,graphite)
  body.box([0,.92,-2.181],[1.36,.09,.03],m.trim,graphite)
  body.box([-.46,.831,-2.196],[.29,.082,.015],m.metal,0xbab4a4)
  for(const z of [-.522,-.15,.31,.471])body.beam([-.75,1.882,z],[.75,1.882,z],.042,m.trim,graphite)
  for(const x of [-.513,-.173,.173,.513]){
    disc(body,[x,1.935,.484],.116,.102,m.trim,dark)
    disc(body,[x,1.935,.492],.088,.005,m.lamps,0xffdfac)
  }
  body.box([0,1.172,-1.4],[1.64,.048,1.14],m.trim,0x41404a)
  body.box([-.365,1.343,-1.669],[.63,.301,.59],m.trim,0x74736a)
  for(const x of [-.576,-.171])body.box([x,1.498,-1.669],[.042,.022,.6],m.trim,dark)
  // Rear-mounted full-size spare with a machined hub.
  disc(body,[.249,1.272,-2.22],.356,-.195,m.trim,0x2d2d35,24)
  disc(body,[.249,1.272,-2.229],.202,-.018,m.metal,0xa49d8c)
  disc(body,[.249,1.272,-2.234],.087,-.011,m.trim,graphite)
  // The front face is visible from the cab-side orbit too.
  disc(body,[.249,1.272,-2.022],.316,-.008,m.trim,graphite)
}

function formula(body:Bodywork,m:Surfaces){
  // Main tub: broad through the cockpit, tapering to the suspended nose cone.
  pod(body,m.trim,[[-2.05,.46,.149,.29],[-1.49,.69,.136,.30],[-.20,.81,.13,.245],[.51,.55,.15,.25],[1.14,.261,.19,.302]],dark)
  pod(body,m.paint,[[-1.91,.2,.238,.508],[-1.31,.35,.22,.753],[-.81,.401,.239,.814],[-.62,.376,.246,.741]])
  pod(body,m.paint,[[.05,.359,.25,.668],[.397,.337,.247,.647],[1.11,.169,.38,.566],[1.83,.10,.317,.427],[2.043,.077,.294,.343]])
  pod(body,m.trim,[[.121,.044,.671,.683],[.41,.041,.644,.66],[1.109,.024,.564,.578],[1.811,.012,.427,.438]],0x373b43)
  body.box([0,.22,-.18],[.849,.106,1.202],m.trim,dark)
  // The open cockpit has a bucket seat, steering wheel, helmet and protective halo.
  pod(body,m.trim,[[-.578,.274,.27,.626],[-.476,.282,.26,.569],[-.099,.235,.253,.354]],0x292a35)
  const helmet=(x:number,y:number,z:number,rx:number,ry:number,rz:number)=>{
    const p=(u:number,v:number):Point=>[x+rx*Math.sin(v)*Math.cos(u),y+ry*Math.cos(v),z+rz*Math.sin(v)*Math.sin(u)]
    for(let j=0;j<7;j++)for(let i=0;i<16;i++){
      const a=i*Math.PI/8,b=(i+1)*Math.PI/8,c=j*Math.PI/7,d=(j+1)*Math.PI/7
      const visor=j>=2&&j<=3&&i>=0&&i<=7
      const material=visor?m.glass:m.lamps
      const tint=visor?0x656a82:j===4?0xf5a45d:0xd8d8d0
      body.quad(p(a,c),p(b,c),p(b,d),p(a,d),material,tint)
    }
  }
  helmet(0,.697,-.365,.179,.185,.176)
  body.beam([-.155,.57,-.14],[.155,.57,-.14],.044,m.trim,dark)
  body.beam([0,.48,-.08],[0,.55,-.14],.031,m.metal,silver)
  body.beam([0,.67,.082],[0,.913,-.083],.033,m.trim,dark)
  for(const side of [-1,1]){
    const P=(x:number,y:number,z:number):Point=>[side*x,y,z]
    body.quad(P(.377,.294,-.66),P(.378,.741,-.62),P(.357,.664,.053),P(.303,.26,.098),m.paint)
    body.beam(P(.364,.704,-.61),P(.343,.653,.048),.058,m.paint)
    body.beam([0,.912,-.081],P(.195,.89,-.139),.04,m.trim,dark)
    body.beam(P(.195,.89,-.139),P(.292,.841,-.48),.046,m.trim,dark)
    body.beam(P(.292,.841,-.48),P(.321,.706,-.604),.045,m.trim,dark)
    pod(body,m.paint,[[-1.48,.094,.241,.404],[-1.00,.179,.242,.538],[-.53,.244,.244,.588],[-.091,.231,.27,.561],[.075,.166,.314,.484]],0xffffff,.501*side)
    body.quad(P(.342,.315,.078),P(.66,.315,.078),P(.659,.463,.078),P(.346,.465,.078),m.trim,dark)
    body.beam(P(.35,.585,.088),P(.526,.693,.054),.024,m.trim,dark)
    body.box(P(.557,.7,.042),[.133,.077,.139],m.paint)
    for(const axle of dimensions.formula.axles){
      const front=axle>0,rootZ=front?.88:-1.06
      body.beam(P(.23,.357,rootZ-.27),P(.79,.325,axle),.041,m.trim,graphite)
      body.beam(P(.20,.432,rootZ+.36),P(.79,.335,axle),.035,m.trim,dark)
      body.beam(P(.211,.54,rootZ),P(.80,.335,axle),.029,m.metal,0x8e8c8a)
      body.beam(P(.22,.246,rootZ),P(.82,.319,axle),.026,m.trim,dark)
    }
    // Each half of the front wing sweeps back to a curved endplate.
    body.quad(P(.05,.204,2.30),P(.984,.205,2.172),P(.982,.266,1.844),P(.073,.241,2.041),m.trim,dark)
    body.quad(P(.137,.259,2.035),P(.967,.292,1.91),P(.963,.33,1.753),P(.154,.278,1.893),m.paint)
    body.quad(P(.994,.18,2.182),P(.994,.19,1.708),P(.994,.414,1.747),P(.994,.345,2.142),m.paint)
    body.box(P(.79,.77,-1.936),[.044,.415,.477],m.paint)
    body.beam(P(.206,.461,-1.75),P(.246,.899,-1.927),.048,m.trim,graphite)
    body.box(P(.591,.294,-2.027),[.157,.064,.137],m.metal,silver)
  }
  pod(body,m.paint,[[-1.29,.13,.704,.789],[-.72,.152,.752,1.019],[-.544,.133,.814,1.054]])
  body.box([0,.974,-.535],[.171,.077,.02],m.trim,dark)
  for(let j=0;j<2;j++){
    const y=.801+j*.129,z=-1.935-j*.059
    body.quad([-.788,y,z+.125],[.788,y,z+.125],[.788,y+.064,z-.136],[-.788,y+.064,z-.136],j?m.paint:m.trim,j?0xffffff:graphite)
  }
  for(let i=-2;i<=2;i++)body.beam([i*.158,.178,-2.031],[i*.175,.289,-1.65],.034,m.trim,graphite)
  body.box([0,.382,-1.973],[.14,.127,.032],m.brake)
  // A compact racing number on either endplate stays legible from the chase camera.
  for(const side of [-1,1]){
    const P=(y:number,z:number):Point=>[side*.816,y,z]
    const stroke=(y1:number,z1:number,y2:number,z2:number)=>body.beam(P(y1,z1),P(y2,z2),.016,m.trim,dark)
    stroke(.843,-2.076,.843,-2.010);stroke(.843,-2.010,.735,-2.010)
    stroke(.735,-2.010,.735,-2.076);stroke(.735,-2.076,.843,-2.076)
    stroke(.843,-1.980,.843,-1.902);stroke(.843,-1.902,.735,-1.948)
  }
}

export function buildGarageModel(model:Exclude<CarModel,'gt'>,body:Bodywork,m:Surfaces){
  if(model==='rally')rally(body,m)
  else if(model==='formula')formula(body,m)
  else muscle(body,m)
}

/** Wheel detail is shared by four animated wheels and released on each model swap. */
export function wheelDetail(model:CarModel,m:Surfaces){
  if(model==='gt')return null
  const b=new Bodywork()
  const polar=(x:number,r:number,a:number):Point=>[x,r*Math.sin(a),r*Math.cos(a)]
  const ring=(x:number,r1:number,r2:number,mat:THREE.Material,c:number)=>{
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16,d=(i+1)*Math.PI/16
      b.quad(polar(x,r1,a),polar(x,r1,d),polar(x,r2,d),polar(x,r2,a),mat,c)
    }
  }
  if(model==='rally'){
    for(let j=0;j<24;j++){
      const a=j*Math.PI/12,d=a+.13
      for(const side of [-1,1]){
        const start=polar(side*.009,.365,a),end=polar(side*.102,.358,a+.083)
        b.beam(start,end,.037,m.trim,0x3c3b40)
        b.quad(polar(side*.078,.358,a),polar(side*.136,.324,a+.091),
          polar(side*.131,.322,d+.091),polar(side*.078,.36,d),m.trim,0x3b3b43)
      }
    }
    ring(.152,.249,.187,m.trim,0x655f57)
    ring(.156,.185,.082,m.metal,0x7f7a73)
    for(let i=0;i<8;i++){const p=polar(.158,.189,i*Math.PI/4);b.box(p,[.012,.023,.023],m.metal,0xd0c5ad)}
  }else if(model==='formula'){
    ring(.145,.304,.296,m.lamps,0xf6c55c)
    ring(.152,.239,.208,m.trim,0x514f55)
    ring(.157,.206,.081,m.trim,0x35353b)
    ring(.174,.073,.035,m.metal,0xcd9d4a)
  }else{
    ring(.148,.286,.278,m.lamps,0xe6ded1)
    ring(.153,.241,.216,m.metal,0xe2d4bf)
  }
  return b.build()
}
