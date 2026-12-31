import test from 'node:test'
import assert from 'node:assert/strict'
import {html,CFG,level,evolve,power,today,seaDays,seaDay,course,launch,flight,target,distance,advance} from './game.mjs'

const day='2026-12-29'
const fresh=()=>launch(1,day)
function hit(g,offset=0){
  const at=g.f.at
  advance(g,at+offset,true)
  // 창 밖의 한 번은 늦은 입력까지 기다린 뒤 판정한다.
  if(offset<0)advance(g,at)
  if(offset<0&&g.wait)advance(g,at+g.wait.w[2]+.01)
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`)

test('파일 크기와 실행 제약',()=>{
  assert.ok(html.length<110000)
  assert.doesNotMatch(html,/https?:|prompt:|\b(?:Worker|alert|confirm|speechSynthesis|XMLHttpRequest|WebSocket)\b|window\./)
  assert.equal(html.match(/\bfetch\(/g)?.length,1)
  assert.match(html,/fetch\(score\?'api\/score':'api\/ranking'/)
})
test('힘은 1.2초마다 왕복하고 톡 눌러도 날아간다',()=>{
  assert.deepEqual([0,300,552,600,648,900,1200,1800].map(power),[0,.5,1,1,1,.5,0,1])
  assert.equal(launch(0,day).v,22)
  assert.equal(fresh().v,22)
})
test('매일 한국 자정에 배치가 바뀌며 예고와 회오리가 겹치지 않는다',()=>{
  assert.equal(today(Date.parse('2026-12-29T14:59:59Z')),day)
  const next=today(Date.parse('2026-12-29T15:00:00Z'))
  assert.equal(next,'2026-12-30')
  assert.deepEqual(course(day),course(day))
  assert.notDeepEqual(course(day),course(next))
  for(let i=0;i<365;i++){
    let prev
    for(const [n,type] of Object.entries(course(today(Date.UTC(2026,0,i+1))))){
      assert.ok(n-CFG.warn>10)
      if(prev)assert.ok(n-prev>=14&&n-prev<=22)
      assert.ok(type===1||type===2&&n>=25||type===3&&n>=40)
      prev=n
    }
  }
})
test('처음 세 번은 두 배, 모든 판정 경계에서 양끝을 포함한다',()=>{
  for(const n of [1,2,3,4,50,100,300]){
    const f=flight(n,0)
    close(f.T,Math.max(400,1000-6*n))
    for(const [k,w] of f.w.entries()){
      close(w,[40,90,150][k]*Math.max(.65,1-.0035*n)*(n<=3?2:1))
      for(const sign of [-1,1]){
        const g=fresh()
        g.f=flight(n,0)
        hit(g,w*sign)
        assert.equal(g.hit.k,k)
        close(g.v,Math.min(22,22*[1,.994,.96][k]+[.55,.15,0][k])-.02-CFG.slope*n)
        const low=fresh()
        low.v=12
        low.f=flight(n,0)
        hit(low,w*sign)
        close(low.v,12*[1,.994,.96][k]+[.55,.15,0][k]-.02-CFG.slope*n)
      }
    }
  }
})
test('400ms 하한 이후에도 가장 긴 늦은 창이 다음 후반부에 닿지 않는다',()=>{
  // 100번째부터 기본 체공과 창 배율이 모두 하한에 고정된다.
  for(let n=1;n<=100;n++){
    const types=n<13?[0]:[0,1,2,3]
    for(const type of types){
      const f=flight(n,0,type)
      assert.ok(f.w[2]<=.45*f.T)
      const shortest=flight(n+1,f.at,2)
      assert.ok(f.w[2]<shortest.T/2)
    }
  }
  close(flight(100,0,1).w[2],146.25)
  close(flight(101,0,2).T/2,160)
})
test('전반부와 후반부에 한 번씩 너무 일찍 누르면 연타로 첨벙이다',()=>{
  const g=fresh()
  assert.equal(advance(g,300,true),'아직!')
  assert.equal(g.f.error,undefined)
  assert.match(advance(g,497,true),/연타/)
  hit(g,-5)
  assert.equal(g.hit.k,3)
  assert.equal(g.early,1)
  assert.equal(g.combo,0)
  assert.equal(g.f.start,994)
  close(g.v,22*.88-.02-CFG.slope)
})
test('늦은 창 동안 다음 도약 중이며 확정 순간까지 거리가 연속이다',()=>{
  const g=fresh()
  advance(g,994)
  assert.equal(g.wait.n,1)
  assert.equal(g.f.start,994)
  assert.equal(g.f.at,1982)
  const before=distance(g,1094)
  close(before,35+22*1.094)
  advance(g,1094,true)
  close(distance(g,1094),before)
  close(distance(g,1294),before+.2*g.v)
  assert.equal(g.hit.k,1)
  assert.equal(g.late,1)
  advance(g,1100,true)
  assert.equal(g.f.error,undefined)
  assert.equal(g.f.at,1982)
})
test('늦은 창이 닫히면 첨벙이고 프레임 간격은 최종 결과를 바꾸지 않는다',()=>{
  const g=fresh(), slow=fresh()
  const tap=g.f.at+g.f.w[2]+.01
  advance(g,tap,true)
  advance(slow,tap,true)
  assert.equal(g.hit.k,3)
  for(let t=1300;!g.end;t+=13)advance(g,t)
  advance(slow,50000)
  assert.deepEqual(g,slow)
  assert.ok(g.v<4)
  close(distance(g,50000),g.d)
})
test('고래는 창이 넓고 딱일 때만 분수와 추가 속도를 준다',()=>{
  const g=fresh()
  while(g.f.type!==1)hit(g)
  const f=g.f
  close(f.w[2],1.5*flight(f.n,0).w[2])
  hit(g)
  assert.ok(g.hit.jet)
  close(g.v,24-.02-CFG.slope*f.n)
  hit(g)
  assert.ok(g.v<22)
})
test('회오리는 세 번 모두 좋아 이상이어야 보너스가 붙고 문어는 한 번만 길어진다',()=>{
  for(const missed of [false,true]){
    const g=fresh()
    while(g.f.type!==2)hit(g)
    for(let i=3;i>0;i--){
      assert.equal(g.f.spin,i)
      close(g.f.T,flight(g.f.n,0).T*.8)
      hit(g,missed&&i===2?100:45)
    }
    assert.equal(g.hit.extra,missed?0:1)
    assert.equal(g.f.type,0)
    while(g.f.type!==3)hit(g)
    close(g.f.T,flight(g.f.n,0).T*1.5)
    hit(g)
    assert.equal(g.hit.extra,1)
    assert.equal(g.f.type,0)
  }
})
test('속도가 7 미만이면 이벤트를 시작하지 않는다',()=>{
  const g=fresh()
  while(!g.events[g.f.n+1])hit(g)
  g.v=6
  hit(g,-10)
  assert.equal(g.f.type,0)
})
test('일곱 단계 경계와 새 판 초기화',()=>{
  const g=fresh()
  for(const [i,d] of CFG.levels.entries()){
    if(i)assert.equal(level(d-.01),i-1)
    assert.equal(level(d),i)
    g.d=d
    evolve(g,0)
    assert.equal(g.level,i)
  }
  assert.equal(level(10000),6)
  const other=fresh()
  assert.equal(other.level,0)
  assert.equal(other.d,35)
  assert.equal(launch(0,day).d,0)
  assert.equal(other.morph,undefined)
})
test('착수 직전 200ms에는 변신을 미루며 판정, 속도, 박자, 거리가 그대로다',()=>{
  const g=fresh(), ref=fresh()
  g.d=ref.d=90
  evolve(g,794)
  evolve(g,993)
  assert.equal(g.level,0)
  hit(g);hit(ref)
  assert.ok(evolve(g,994))
  assert.equal(g.level,1)
  for(let i=0;i<50;i++){
    hit(g,30);hit(ref,30)
    evolve(g,g.f.start+30)
  }
  for(const k of ['f','v','d','hit','combo'])assert.deepEqual(g[k],ref[k])
})
test('세 번 딱 맞힌 뒤 손을 놓으면 남은 착수는 미입력으로 집계한다',()=>{
  const g=fresh()
  for(let i=0;i<3;i++)hit(g)
  advance(g,50000)
  assert.equal(g.missed,g.count-3)
  assert.equal(g.early+g.late,0)
})
test('놓친 착수 직후 첫 입력만 늦음으로 알려 주고 다음 판정과 물리는 유지한다',()=>{
  const g=fresh(), ref=fresh()
  for(let i=0;i<3;i++){hit(g);hit(ref)}
  const at=g.f.at
  advance(g,at+210,true)
  advance(g,at+230,true)
  advance(ref,at+230)
  assert.equal(g.late,1)
  assert.equal(g.hit.e,210)
  assert.equal(g.hit.k,3)
  for(const k of ['f','v','d','combo','count'])assert.deepEqual(g[k],ref[k])
  hit(g)
  assert.equal(g.hit.k,0)
  advance(g,g.f.start+220,true)
  assert.equal(g.late,1)
})
test('상한에 막힌 문어 보너스는 표시하지 않고 여유가 있을 때만 표시한다',()=>{
  const g=fresh()
  while(g.f.type!==3)hit(g)
  const low=structuredClone(g), partial=structuredClone(g)
  low.v=12
  partial.v=21.2
  hit(g);hit(low);hit(partial)
  close(partial.hit.bonus,.25)
  assert.equal(g.hit.bonus,0)
  assert.equal(low.hit.bonus,1)
})
test('방치하면 네 번 튕기고 시작 보너스만큼 거리가 늘어난다',()=>{
  for(const [ms,bonus] of [[0,0],[449,0],[450,15],[551,15],[552,35],[648,35],[649,15],[750,15],[751,0]]){
    const g=launch(power(ms),day)
    assert.equal(g.headStart,bonus)
    advance(g,10000)
    assert.ok(g.end)
    assert.equal(g.count,4)
    close(g.d,66.770600318128+bonus)
    assert.equal(level(g.d),bonus===35?1:0)
  }
})
test('연속 첨벙은 점점 더 감속하고 아슬, 좋아, 딱 모두 초기화한다',()=>{
  for(const offset of [0,60,120]){
    const g=fresh()
    for(const [n,mult] of [.88,.72,.49].entries()){
      const before=g.v
      hit(g,-400)
      close(g.v,before*mult-CFG.drag-CFG.slope*(n+1))
      assert.equal(g.streak,n+1)
    }
    hit(g,offset)
    assert.equal(g.streak,0)
    const v=g.v
    hit(g,-350)
    close(g.v,v*.88-CFG.drag-CFG.slope*5)
  }
})
test('고리 반지름으로 읽은 판정과 실제 누른 판정은 착수 전후와 경계에서 일치한다',()=>{
  for(const [n,type] of [[1,0],[3,0],[4,0],[15,1],[29,2],[47,3],[100,0],[115,1],[120,2]]){
    const f=flight(n,0,type)
    const {inner,outer}=target(f,f.at)
    close(outer-inner,2*CFG.ringSpeed*f.w[0])
    const offsets=[0,40,90,150,...f.w.flatMap(ms=>[ms-.01,ms,ms+.01])]
    for(const ms of offsets)for(const sign of [-1,1]){
      const g=fresh()
      g.f=flight(n,0,type)
      const {r,k}=target(g.f,f.at+ms*sign)
      const delta=Math.abs(r-(inner+outer)/2)/CFG.ringSpeed
      const byRadius=r>=inner-1e-7&&r<=outer+1e-7?0:delta<=f.w[1]+1e-7?1:delta<=f.w[2]+1e-7?2:3
      hit(g,ms*sign)
      assert.equal(g.hit.k,byRadius)
      assert.equal(k,byRadius)
    }
    for(let ms=-150;ms<150;ms++){
      close(target(f,f.at+ms).r-target(f,f.at+ms+1).r,CFG.ringSpeed)
    }
  }
})
test('입력 자국은 처음 누른 순간의 고리 반지름에 남는다',()=>{
  for(const dt of [-95,55]){
    const g=fresh(),f=g.f
    hit(g,dt)
    advance(g,f.at+80,true)
    close(g.trace.r,target(f,f.at+dt).r)
    assert.equal(g.trace.t,f.at+dt)
  }
})
test('초당 8번 연타해도 방치보다 멀리 가거나 오래 버티지 못한다',()=>{
  const idle=fresh()
  advance(idle,20000)
  for(let start=0;start<125;start++){
    const g=fresh()
    for(let t=start;t<20000&&!g.end;t+=125)advance(g,t,true)
    assert.ok(g.end&&g.end<=idle.end&&g.d<=idle.d&&g.count<=idle.count)
  }
})

test('60ms 늦게 눌러도 65초 이상 버티며 한 번 놓친 뒤 10번 맞히면 힘을 되찾는다',()=>{
  const late=fresh(), g=fresh()
  while(!late.end&&late.count<600)hit(late,60)
  assert.ok(late.end>65000)
  for(let n=1;n<20;n++)hit(g)
  const before=g.v
  advance(g,g.f.at+300)
  close(g.v,before*.88-.02-CFG.slope*20)
  for(let i=0;i<10;i++)hit(g)
  assert.equal(g.combo,10)
  assert.equal(g.hit.prize,CFG.prize)
  assert.ok(g.v>before-.1)
})
test('연습은 실패한 단계를 반복하고 힘이 줄지 않으며 세 가지 보상을 직접 받는다',()=>{
  const g=Object.assign(launch(0,day),{lesson:2,done:0})
  const miss=()=>{
    const v=g.v,n=g.lesson
    advance(g,g.f.at+g.f.w[2]+1)
    assert.equal(g.v,v)
    assert.equal(g.lesson,n)
    assert.equal(g.end,undefined)
  }
  for(let i=0;i<80;i++)miss()
  for(let i=0;i<3;i++)hit(g,65)
  assert.equal(g.lesson,3)
  assert.equal(g.f.type,1)
  miss()
  hit(g,-70)
  assert.equal(g.lesson,3)
  hit(g,20)
  assert.equal(g.hit.bonus,2)
  assert.equal(g.lesson,4)
  assert.ok(g.contact.w[2]<g.f.T/2)
  assert.ok(target(g.contact,g.contact.at+g.contact.w[2]).r>0)
  hit(g)
  miss()
  for(let j=3;j>0;j--){
    assert.equal(g.f.spin,j)
    hit(g,90)
  }
  assert.equal(g.hit.bonus,1)
  assert.equal(g.lesson,5)
  miss()
  assert.ok(g.f.T>1400)
  hit(g,-30)
  assert.equal(g.lesson,6)
  assert.equal(g.hit.bonus,1)
  assert.equal(g.v,24)
})
test('날짜마다 앞 세 배치가 달라지고 후반의 느린 세 번은 미리 알 수 있다',()=>{
  const patterns=new Set()
  let prev,repeat=0
  for(let i=0;i<730;i++){
    const e=course(today(Date.UTC(2026,0,1+i)))
    const first=Object.keys(e)[0]
    if(prev===first)repeat++
    prev=first
    patterns.add(Object.values(e).slice(0,3).join())
  }
  assert.ok(repeat<260)
  assert.ok(patterns.size>4)
  const g=fresh()
  while(g.f.type!==4&&g.count<150)hit(g)
  assert.ok(g.count>100)
  assert.ok(g.events[g.f.n-7])
  for(let i=3;i>0;i--){
    const f=g.f
    assert.equal(f.type,4)
    assert.equal(f.spin,i)
    close(f.T,400*CFG.slow)
    close(target(f,f.at).r,CFG.radius)
    hit(g,24)
    assert.equal(g.hit.k,0)
    assert.equal(g.hit.extra,0)
  }
  assert.equal(g.f.type,0)
})

test('2·8·20번째와 고래 도약에서 한 번 빠른 입력 뒤 정각에 다시 맞힌다',()=>{
  for(const n of [2,8,13,14,20,50,100]){
    for(const phase of ['앞','뒤']){
      const g=fresh()
      while(g.f.n<n)hit(g)
      const {at,T,w,start}=g.f
      const t=phase==='앞'?start+T*.44:at-w[2]-60
      const v=g.v
      assert.equal(advance(g,t,true),'아직!',n+' '+phase)
      assert.equal(g.f.error,undefined)
      assert.equal(g.v,v)
      advance(g,at,true)
      assert.equal(g.hit.k,0)
      assert.equal(g.combo,n)
      if(n===13)assert.ok(g.hit.jet)
      if(n===14)assert.ok(g.hit.before>22)
    }
  }
})
test('한 번 이르면 늦은 창 끝에서도 살리고 다음 박자에 벌점이 없다',()=>{
  const g=fresh()
  const {at,w}=g.f
  assert.equal(advance(g,at-w[2]-70,true),'아직!')
  advance(g,at+w[2],true)
  assert.equal(g.hit.k,2)
  assert.equal(g.late,1)
  assert.equal(g.early,0)
  assert.equal(g.f.early,undefined)
  assert.equal(advance(g,g.f.at-400,true),'아직!')
  hit(g)
  assert.equal(g.hit.k,0)
})
test('앞 착수보다 늦은 입력은 다음 도약의 만회 기회를 쓰지 않는다',()=>{
  const g=fresh()
  for(let i=0;i<3;i++)hit(g)
  assert.equal(advance(g,g.f.at+200,true),'늦어!')
  assert.equal(g.f.early,undefined)
  assert.equal(advance(g,g.f.at-220,true),'아직!')
  hit(g)
  assert.equal(g.hit.k,0)
})
test('연습 고래도 한 번은 만회할 수 있고 두 번째 이른 입력에는 즉시 경고한다',()=>{
  const g=Object.assign(fresh(),{lesson:2,done:0})
  for(let i=0;i<3;i++)hit(g)
  assert.equal(g.lesson,3)
  for(const dt of [-480,-300])assert.match(advance(g,g.f.at+dt,true),dt===-480?/아직/:/연타/)
  hit(g)
  assert.equal(g.hit.k,3)
  assert.equal(g.lesson,3)
  assert.equal(advance(g,g.f.at-310,true),'아직!')
  hit(g)
  assert.equal(g.lesson,4)
  assert.equal(g.hit.jet,true)
})

test('오늘의 바다 문구가 1년 동안 실제로 더 자주 배정된 이벤트와 일치한다',()=>{
  const names=['고래 떼가 오는 날','바람 부는 날','문어 소풍날']
  const visits=['고래가 자주 와요','회오리가 자주 와요','문어가 자주 와요']
  const totals=names.map(()=>[0,0,0,0])
  for(let i=1;i<=365;i++){
    const date=today(Date.UTC(2026,0,i))
    const theme=seaDay(date)
    const rows=Object.entries(course(date))
    // 세 종류가 모두 나올 수 있는 구간부터 다섯 자리마다 대표 이벤트가 세 번 나온다.
    const bag=rows.filter(([n])=>n>=40).slice(0,5).map(([,type])=>type)
    const common=bag.find(type=>bag.filter(x=>x===type).length===3)
    assert.equal(theme.type,common,date)
    assert.equal(theme.name,names[common-1])
    assert.equal(theme.visit,visits[common-1])
    const counts=totals[common-1]
    counts[0]++
    for(const [n,type] of rows)if(n<=150)counts[type]++
  }
  assert.equal(seaDays.length,3)
  totals.forEach(([days,...counts],i)=>{
    assert.ok(days>0)
    assert.equal(counts.indexOf(Math.max(...counts)),i)
    console.log(names[i],days,counts.map(x=>(x/days).toFixed(2)))
  })
})
