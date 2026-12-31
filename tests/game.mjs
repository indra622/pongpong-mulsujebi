import {readFileSync} from 'node:fs'
export const html=readFileSync(new URL('../mini-app/index.html',import.meta.url),'utf8')
const code=html.match(/<script id="rules">([\s\S]*?)<\/script>/)[1]
export const {CFG,level,evolve,power,today,seaDays,seaDay,course,launch,flight,target,distance,advance}=
  Function(code+'\nreturn {CFG,level,evolve,power,today,seaDays,seaDay,course,launch,flight,target,distance,advance}')()
