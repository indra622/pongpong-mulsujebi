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
        hidden:true,style:{},value:'',clientWidth:390,clientHeight:844,
        classList:{add(){},remove(){}},getBoundingClientRect(){return {width:390,height:844,left:0,top:0,right:390,bottom:844}},
        addEventListener(name,fn){this['on'+name]=fn},setAttribute(){},setPointerCapture(){},focus(){},getContext:()=>({setTransform(){}})
      })
      return nodes.get(key)
    },
    addEventListener(name,fn){this['on'+name]=fn}
  }
  const ctx=createContext({
    document,location:{protocol:"file:"},navigator:{},clearTimeout,setTimeout,AbortController,devicePixelRatio:1,performance:{now:()=>now},matchMedia:()=>({matches:false}),
    ResizeObserver:class{observe(){}},requestAnimationFrame(){}
  })
  ctx.window=ctx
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
  assert.equal(run('game.v'),22)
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
      assert.equal(run('game.v'),22)
      assert.equal(run('game.d'),0)
    }else{
      assert.equal(run('game.v'),22)
      assert.equal(run('game.d'),duration===180?0:35)
    }
  }
})
test('스페이스 충전 중 포커스를 잃고 키를 밖에서 떼도 다음 클릭이 동작한다',()=>{
  const {document,pointer,run}=screen()
  document.onkeydown({code:'Space',timeStamp:2,preventDefault(){}})
  document.onfocusout?.()
  pointer('down',100)
  pointer('up',700)
  assert.equal(run('game?.v'),22)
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
test('복사가 막히면 문구를 선택한다',async()=>{
  const {run}=screen()
  await run(`
    let selected
    document.createRange=()=>({selectNodeContents:node=>{selected=node.textContent}})
    const getSelection=()=>({removeAllRanges(){},addRange(){}})
    $('#words').textContent='오늘의 바다 512m'
    $('#copy').onclick()
  `)
  assert.equal(run('selected'),'오늘의 바다 512m')
})
test('포인터 캡처가 거부돼도 누르고 떼면 날아간다',()=>{
  const {pointer,run}=screen()
  run("canvas.setPointerCapture=()=>{throw Error('no pointer')}")
  pointer('down',100)
  pointer('up',700)
  assert.equal(run('game.v'),22)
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
  assert.equal(run('game.v'),22)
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

test('공유 최고 기록과 닫은 초안을 보내지 않고 서버가 확인한 닉네임만 자동 등록한다',async()=>{
  const {run}=screen()
  run(`
    const sent=[]
    globalThis.fetch=async (url,options)=>{
      const record=JSON.parse(options.body)
      sent.push(record)
      return {ok:true,status:200,json:async()=>({rankings:[],player_count:1,me:{...record,nickname:'서버이름',rank:1},updated:true})}
    }
    rankState='ready'
    store.all=2800;store.skips=210
    nickInput.value='고민중'
    closeRank()
  `)
  await run("submitScore('rank')")
  assert.equal(run('sent.length'),0)
  run('game=launch(0,today());advance(game,50000);finish()')
  assert.equal(run('sent.length'),0)
  await run("cardNick.value='최초등록';submitScore('card')")
  assert.equal(run('JSON.stringify(sent[0])'),JSON.stringify({nickname:'최초등록',distance:66,skips:4}))
  run("nickInput.value='취소한이름';game=launch(1,today());advance(game,50000);finish()")
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(run('JSON.stringify(sent[1])'),JSON.stringify({nickname:'서버이름',distance:101,skips:4}))
  assert.equal(run('store.all'),2800)
})
test('조회 중에는 안내하고 카드와 랭킹의 중복 입력을 한 번만 제출한다',async()=>{
  const {run}=screen()
  run(`
    location.protocol='https:'
    let reply,requests=0
    globalThis.fetch=()=>{requests++;return new Promise(resolve=>{reply=resolve})}
    const query=loadRanking()
    game=launch(0,today());advance(game,50000);finish()
    nickInput.value=cardNick.value='시험'
    rankSubmit.onclick()
  `)
  assert.ok(run("rankSubmit.disabled&&rankRoNote.textContent.includes('불러오는')"))
  assert.equal(run('requests'),1)
  await run('reply({ok:true,status:200,json:async()=>({rankings:[],me:null})});query')
  assert.equal(run('rankEmpty.hidden'),false)
  run(`
    const submit=rankSubmit.onclick()
    cardRankBtn.onclick()
    for(const input of [cardNick,nickInput])input.onkeydown({key:'Enter',preventDefault(){}})
    autoRegister()
  `)
  assert.equal(run('requests'),2)
  await run("reply({ok:false,status:422,json:async()=>({error:'이름 오류'})});submit")
  assert.equal(run('rankMsg.textContent'),'이름 오류')
  run('nickInput.oninput()')
  assert.equal(run('rankMsg.textContent'),'')
  assert.equal(run('rankMe'),null)
})
test('이름 길이는 서버처럼 정규화한 유니코드 문자 단위로 센다',()=>{
  const {run}=screen()
  assert.equal(run("Array.from(cleanNick('😀'.repeat(16))).length"),16)
  assert.equal(run("cleanNick('  돌\\u200b\\u202e ')"),'돌')
})
test('연습에서 흰 선을 맞히면 거리 보너스 없이 성공을 표시한다',()=>{
  const {run,pointer}=screen()
  run('menu(true)')
  pointer('down',0);pointer('up',552)
  assert.ok(run('game.practiceStart&&game.lesson===2&&game.headStart===0&&game.d===0'))
})

test('빈 목록과 등록 500, 다시 조회, 서버의 보기 전용 응답을 구분한다',async()=>{
  const {run}=screen()
  await run(`
    location.protocol='https:'
    let status=200
    globalThis.fetch=async()=>({status,ok:status===200,json:async()=>({rankings:[],me:null,player_count:0})})
    loadRanking()
  `)
  assert.ok(run("rankState==='ready'&&!rankEmpty.hidden&&retryRank.hidden"))
  await run(`
    sessionBest={distance:66,skips:4}
    nickInput.value='전송 실패 이름'
    status=500
    submitScore('rank')
  `)
  assert.ok(run("rankState==='error'&&!retryRank.hidden&&rankEmpty.hidden&&!rankMe"))
  await run('status=200;retryRank.onclick()')
  assert.ok(run("rankState==='ready'&&retryRank.hidden"))
  await run('status=403;loadRanking()')
  assert.ok(run("rankState==='readonly'&&rankEmpty.hidden&&cardRank.hidden&&retryRank.hidden"))
})

test('거리와 횟수는 한 판에서 함께 고르고 서버가 아는 더 높은 내 기록도 유지한다',()=>{
  const {run}=screen()
  run(`
    rankMe={nickname:'내 이름',distance:785,skips:65}
    store.all=3500;store.skips=325
    sessionBest={distance:720,skips:82}
  `)
  assert.deepEqual([...run('[myBestRecord().distance,myBestRecord().skips]')],[785,65])
  run('sessionBest.distance=785')
  assert.deepEqual([...run('[myBestRecord().distance,myBestRecord().skips]')],[785,82])
})

test('첫 화면의 날 이름은 설명 2쪽을 바로 열고 닫으면 첫 화면으로 돌아온다',()=>{
  const {run,pointer,document}=screen()
  run('controls();dayButton.onclick()')
  assert.ok(run('help&&guidePage===2&&dayButton.hidden&&rankBtn.hidden&&!pager.hidden'))
  assert.equal(run('pageNo.textContent'),'2 / 2')
  pointer('down',100);pointer('up',210)
  assert.ok(run('!game&&held==null'))
  run('pager.onclick()')
  assert.equal(run('pageNo.textContent'),'1 / 2')
  run('pager.onclick();ask.onclick()')
  assert.ok(run('!help&&!dayButton.hidden&&pager.hidden&&pageNo.hidden'))
  run('ask.onclick()')
  assert.equal(run('guidePage'),1)
  document.onkeydown({key:'Escape'})
  assert.ok(run('!help&&!training&&!game'))
})
test('양쪽에서 연습을 시작할 수 있고 던지는 중에는 날 이름 버튼이 사라진다',()=>{
  for(const entry of ['ask','dayButton']){
    const {run,pointer}=screen()
    run(entry+'.onclick();go.onclick()')
    assert.ok(run('training&&!help&&dayButton.hidden&&pager.hidden&&rankBtn.hidden'))
    run('learn.onclick()')
    pointer('down',100)
    run('controls()')
    assert.ok(run('dayButton.hidden'))
    pointer('up',200)
    run('controls()')
    assert.ok(run('dayButton.hidden&&!help&&!training&&game.v===22'))
  }
})
test('결과에서 설명을 넘기고 닫아도 기록과 카드 버튼이 남는다',()=>{
  const {run}=screen()
  run('game=launch(1,today());advance(game,50000);finish();shown=50000;controls();ask.onclick();pager.onclick()')
  assert.ok(run('post.hidden&&guidePage===2'))
  run('showGuide(0)')
  assert.ok(run('!help&&!post.hidden&&dayButton.hidden&&game.saved&&shown===50000'))
})
