import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createContext,runInContext} from 'node:vm'
import {html,launch,advance} from './game.mjs'

function screen(){
  let now=0
  const nodes=new Map()
  const document={
    hidden:true,body:{},
    querySelector(key){
      if(!nodes.has(key))nodes.set(key,{
        hidden:true,style:{},clientWidth:390,clientHeight:844,
        setAttribute(){},setPointerCapture(){},focus(){},getContext:()=>({setTransform(){}})
      })
      return nodes.get(key)
    },
    addEventListener(name,fn){this['on'+name]=fn}
  }
  const ctx=createContext({
    document,devicePixelRatio:1,performance:{now:()=>now},matchMedia:()=>({matches:false}),
    ResizeObserver:class{observe(){}},requestAnimationFrame(){}
  })
  const run=code=>runInContext(code,ctx)
  for(const [,source] of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))run(source)
  document.hidden=false
  const canvas=document.querySelector('canvas')
  function pointer(action,timeStamp,pointerId=1){
    now=timeStamp
    run('lastFrame=performance.now()')
    canvas['onpointer'+action]({timeStamp,pointerId,isPrimary:pointerId===1,button:0})
  }
  return {run,document,pointer,clock:t=>{now=t}}
}
test('침몰 뒤 마지막 첨벙만 한 번 내고 다음 착수음은 예약하지 않는다',()=>{
  const {run}=screen()
  run(`
    game=launch(1,today())
    for(let i=0;i<20;i++)advance(game,game.f.at,true)
    advance(game,50000)
    const notes=[]
    tone=hz=>notes.push(hz)
    for(let ms=0;ms<720;ms+=10)sounds(game,game.end+ms)
  `)
  assert.deepEqual([...run('notes')],[112,107])
})
test('충전은 한 손가락만 맡고 비행 중 다른 손가락이 박자를 누를 수 있다',()=>{
  const {pointer,run}=screen()
  pointer('down',0)
  pointer('down',80,2)
  pointer('up',130,2)
  assert.equal(run('game'),undefined)
  pointer('up',600)
  assert.equal(run('game.v'),20)
  pointer('down',710)
  pointer('down',1594,2)
  pointer('up',1600,2)
  pointer('down',1610,2)
  pointer('up',1630,2)
  assert.equal(run('game.combo'),1)
  // 두 번째 도약의 한 번 빠른 탭은 다른 손가락으로 만회할 수 있다.
  pointer('down',2150,2)
  assert.equal(run('note'),'아직!')
  pointer('down',2582,3)
  assert.equal(run('game.hit.k'),0)
  assert.equal(run('game.early'),0)
  assert.equal(run('game.combo'),2)
})
test('재시작은 400ms 보호하고 180ms 미만은 준비만, 길게 누르면 그대로 던진다',()=>{
  for(const [start,duration] of [[399,600],[400,179],[400,180],[420,600]]){
    const {pointer,run}=screen()
    run('game=launch(1,today());advance(game,50000);shown=0')
    pointer('down',start)
    pointer('up',start+duration)
    if(start<400)assert.equal(run('shown'),0)
    else if(duration<180){
      assert.equal(run('game'),null)
      pointer('down',900)
      pointer('up',910)
      assert.equal(run('game.v'),16+4/60)
    }else assert.equal(run('game.v'),duration===180?17.2:20)
  }
})
test('스페이스 충전 중 포커스를 잃고 키를 밖에서 떼도 다음 클릭이 동작한다',()=>{
  const {document,pointer,run}=screen()
  document.onkeydown({code:'Space',timeStamp:2,preventDefault(){}})
  document.onfocusout?.()
  pointer('down',100)
  pointer('up',700)
  assert.equal(run('game?.v'),20)
})
test('발사음은 오디오 재개가 200ms 이내에 끝난 경우에만 한 번 난다',async()=>{
  for(const delay of [60,200,201]){
    const {pointer,run,clock}=screen()
    run(`
      let finishResume,starts=0
      audio={state:'suspended',resume:()=>new Promise(ok=>{finishResume=ok}),
        createOscillator(){starts++;throw Error('test stops here')}}
    `)
    pointer('down',1)
    pointer('up',100)
    assert.equal(run('starts'),0)
    clock(100+delay)
    run("audio.state='running';finishResume()")
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(run('starts'),delay<=200?1:0)
  }
})
test('공유 요청이 거절되면 문구를 선택한다',async()=>{
  const {run}=screen()
  await run(`
    let selected
    const navigator={share:async()=>{throw Error('denied')}}
    document.createRange=()=>({selectNodeContents:node=>{selected=node.textContent}})
    const getSelection=()=>({removeAllRanges(){},addRange(){}})
    $('#words').textContent='오늘의 바다 512m'
    $('#share').onclick()
  `)
  assert.equal(run('selected'),'오늘의 바다 512m')
})
test('포인터 캡처가 거부돼도 누르고 떼면 날아간다',()=>{
  const {pointer,run}=screen()
  run("canvas.setPointerCapture=()=>{throw Error('no pointer')}")
  pointer('down',100)
  pointer('up',700)
  assert.equal(run('game.v'),20)
})
test('중단된 오디오가 탭 끝에 다시 실행되고 음소거를 풀면 한 번만 울린다',async()=>{
  const {pointer,run}=screen()
  run(`
    game=launch(1,today())
    audio={state:'interrupted',resume:async()=>{await Promise.resolve();audio.state='running'}}
  `)
  pointer('down',100)
  pointer('up',150)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(run('audio.state'),'running')
  run(`
    store.mute=true
    audio.state='suspended'
    let checks=0
    tone=()=>{if(audio.state==='running')checks++}
    sound.onclick()
  `)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(run('checks'),1)
})
test('게임 안에서 버튼으로 옮길 때는 계속하고 바깥으로 포커스를 옮기면 멈춘다',()=>{
  const {pointer,document,run,clock}=screen()
  pointer('down',10)
  pointer('up',100)
  clock(250)
  document.onfocusout({relatedTarget:document.querySelector('#sound')})
  assert.equal(run('paused'),undefined)
  document.onfocusout({relatedTarget:null})
  assert.equal(run('paused'),250)
  clock(500)
  document.onvisibilitychange()
  assert.equal(run('paused'),250)
})
test('캔버스 크기가 0인 동안에는 그리지 않고 다시 크기가 생기면 복구한다',()=>{
  const {run}=screen()
  run('canvas.clientWidth=0;resize()')
  assert.ok(run('!S&&[W,H,L].every(Number.isFinite)'))
  run('canvas.clientWidth=390;resize()')
  assert.equal(run('S'),1)
})
test('늦은 창이 끝날 때까지 그리는 고리는 다음 도약이 아닌 방금 착수한 시각을 따른다',()=>{
  const {run}=screen()
  run(`
    const rings=[]
    oval=(x,y,r,h,b,s,w)=>{if(s)rings.push([r,w])}
    group=pop=draw=shine=()=>{}
    c={setLineDash(){}}
    game=launch(1,today())
    for(const t of [844,904,954,994,1034,1084]){
      advance(game,t)
      aim(game,t,0,0,0)
    }
  `)
  const rings=run('rings')
  for(const [i,ms] of [-150,-90,-40,0,40,90].entries()){
    const [band,moving]=[rings[4*i+1],rings[4*i+3]]
    const g=launch(1,'2026-12-29')
    const at=g.f.at
    advance(g,at+ms,true)
    if(ms<0)advance(g,at)
    assert.equal(Math.abs(moving[0]-band[0])<=band[1]/2,g.hit.k===0)
    assert.equal(moving[1]===9,g.hit.k===0)
  }
})

test('연습의 거리, 진화, 깃발은 기록에 남지 않는다',()=>{
  const {run,pointer}=screen()
  run('store.all=555;store.high=3;menu(true)')
  pointer('down',0);pointer('up',450)
  run('advance(game,65000);finish()')
  assert.ok(run('game.lesson===2&&!game.flag&&!game.end&&store.all===555&&store.high===3&&store.daily===0'))
  run('menu(false)')
  assert.equal(run('game'),null)
})
test('버튼에 둔 스페이스는 투척하지 않고 잘못된 시각만 보정한다',()=>{
  const {document,run,clock}=screen()
  document.onkeydown({code:'Space',target:{tagName:'BUTTON'},preventDefault(){assert.fail()}})
  assert.equal(run('held'),undefined)
  clock(1000)
  assert.equal(run('time({timeStamp:923})'),923)
  for(const t of [1,1101,NaN,Infinity])assert.equal(run('time({timeStamp:'+t+'})'),1000)
})
test('침몰 뒤 결과가 뜨기 전에 숨겨도 점수와 최종 단계가 남는다',()=>{
  const {run,document}=screen()
  run('game=launch(1,today());for(let j=0;j<8;j++)advance(game,game.f.at,true);advance(game,50000);evolve(game,game.end)')
  document.hidden=true
  document.onvisibilitychange()
  assert.ok(run('store.all===floor(game.d)&&store.high===game.level&&game.saved'))
})
test('프레임이 250ms 넘게 끊기면 밀린 착수를 채점하지 않고 한 도약 이상 준비한다',()=>{
  const {run,clock}=screen()
  run('game=launch(1,today());lastFrame=620;stalled(870)')
  assert.equal(run('paused'),undefined)
  clock(4400)
  run('stalled(4400);down({timeStamp:4400},2)')
  assert.equal(run('paused'),620)
  assert.equal(run('game.count'),0)
  assert.ok(run('resumeAt-4400>=game.f.T'))
})
test('마우스를 끌어 가장자리에 놓으면 다음 터치가 곧바로 충전을 시작한다',()=>{
  const {run,pointer}=screen()
  run("canvas.onpointerdown({button:0,pointerType:'mouse',pointerId:7,isPrimary:true,timeStamp:0});canvas.onpointermove({pointerId:7,buttons:1,offsetX:18,offsetY:340})")
  assert.equal(run('held'),null)
  pointer('down',100);pointer('up',700)
  assert.equal(run('game.v'),20)
})

test('재개 대기 중에도 터치 흔적을 남기고 준비가 끝난 직후 첫 탭을 처리한다',()=>{
  const {run,pointer}=screen()
  run("game=launch(1,today());paused=985;audio={state:'suspended',resume:()=>new Promise(()=>{})}")
  pointer('down',1200)
  const until=run('resumeAt')
  pointer('down',until-60,2)
  assert.equal(run('taps.length'),2)
  assert.equal(run('game.count'),0)
  pointer('down',until+9,3)
  assert.equal(run('paused'),null)
  assert.equal(run('game.hit.k'),0)
  assert.equal(run('taps.length'),3)
})
test('크기가 바뀌고 소리가 막힌 상태에서도 캔버스의 두 손가락이 한 판정을 만회한다',()=>{
  const {run,pointer}=screen()
  pointer('down',100)
  pointer('up',110)
  run("canvas.clientWidth=320;canvas.clientHeight=568;resize();audio={state:'interrupted'}")
  pointer('down',530,2)
  assert.equal(run('note'),'아직!')
  pointer('down',1104,3)
  assert.equal(run('game.hit.k'),0)
  assert.equal(run('taps.length'),3)
})
