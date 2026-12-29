import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createContext,runInContext} from 'node:vm'
import {html} from './game.mjs'

function screen(){
  let now=0
  const nodes=new Map()
  const document={
    hidden:true,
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
  assert.deepEqual([...run('notes')],[172])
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
  pointer('down',2150,2)
  pointer('down',2582,3)
  assert.equal(run('game.hit.k'),3)
  assert.equal(run('game.early'),1)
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
      assert.equal(run('game.v'),14.1)
    }else assert.equal(run('game.v'),duration===180?15.8:20)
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
