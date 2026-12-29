import test from 'node:test'
import assert from 'node:assert/strict'
import {launch,advance,today,CFG} from './game.mjs'

let seed=20261229
function rand(){
  seed=(Math.imul(1664525,seed)+1013904223)>>>0
  return (seed+.5)/4294967296
}
function normal(){
  return Math.sqrt(-2*Math.log(rand()))*Math.cos(2*Math.PI*rand())
}
function play(i,sd,miss,spam,q=1){
  const g=launch(q,today(Date.UTC(2026,0,1+i)))
  let next=rand()*125
  while(!g.end){
    assert.ok(g.count<600)
    const {at}=g.f
    if(spam){
      while(next<at){
        advance(g,next,true)
        next+=125
      }
    }else if(rand()>=miss){
      advance(g,at+sd*normal(),true)
    }
    if(g.f.at===at)advance(g,at)
  }
  return [g.end/1000,g.count,g.d]
}
test('봇마다 2,000판을 던진다',()=>{
  const rows=[]
  for(const [bot,sd,miss,min,max] of [
    ['초보',95,.08,20,40],['보통',55,.02,40,70],['고수',28,0,75,120],
    ['신',0,0,0,240],['방치',0,1],['연타',0,0]
  ]){
    const games=Array.from({length:2000},(_,i)=>play(i,sd,miss,bot==='연타'))
    function median(j){
      const col=games.map(x=>x[j]).sort((a,b)=>a-b)
      return (col[999]+col[1000])/2
    }
    const rates=CFG.levels.slice(1).map(d=>games.filter(g=>g[2]>=d).length/20)
    console.log(bot, '단계별 도달률(%)',rates)
    const time=median(0)
    rows.push({bot,time:+time.toFixed(2),count:median(1),meters:+median(2).toFixed(1),
      longest:+Math.max(...games.map(x=>x[0])).toFixed(2),min,max})
  }
  console.table(rows)
  for(const row of rows.slice(0,4))assert.ok(row.time>=row.min&&row.time<=row.max,row.bot)
  assert.ok(rows[3].longest<240)
  assert.ok(rows[4].count<=5&&rows[4].meters<60)
  for(const key of ['time','meters','count'])assert.ok(rows[5][key]<=rows[4][key])
})

test('짧게 던져도 초보 대부분이 두 번 진화한다',()=>{
  const runs=Array.from({length:2000},(_,i)=>play(i,95,.08,false,0))
  const rates=CFG.levels.slice(1).map(d=>runs.filter(g=>g[2]>=d).length/20)
  console.log('짧은 투척 초보 도달률(%)',rates)
  assert.ok(rates[1]>80)
})

test('같은 300개 입력을 120일에 적용했을 때 일별 시간과 거리 중앙값은 ±12% 이내다',()=>{
  for(const [sd,miss] of [[95,.08],[55,.02],[28,0],[0,0]]){
    const days=Array.from({length:120},(_,day)=>{
      const games=Array.from({length:sd?300:1},(_,i)=>{
        seed=20261229+Math.imul(i,7919)
        return play(day,sd,miss,false)
      })
      return [0,2].map(k=>{
        const values=games.map(a=>a[k]).sort((a,b)=>a-b)
        return sd?(values[149]+values[150])/2:values[0]
      })
    })
    for(const j of [0,1]){
      const v=days.map(a=>a[j]).sort((a,b)=>a-b)
      const median=(v[59]+v[60])/2
      const dev=Math.max(1-v[0]/median,v.at(-1)/median-1)
      console.log(sd,j?'거리':'시간',v[0],median,v.at(-1),dev)
      assert.ok(dev<=.12)
    }
  }
})
