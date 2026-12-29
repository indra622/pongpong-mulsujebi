import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'

const policy="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:"
createServer((req,res)=>{
  if(req.url==='/favicon.ico')return res.writeHead(204).end()
  res.setHeader('Content-Type','text/html; charset=utf-8')
  if(req.url==='/game'){
    res.setHeader('Content-Security-Policy',policy)
    res.end(readFileSync(new URL('../mini-app/index.html',import.meta.url)))
  }else{
    res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body{margin:0}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style>
    <iframe sandbox="allow-scripts allow-forms" src="/game"></iframe>`)
  }
}).listen(Number(process.env.PORT||41367),'127.0.0.1',function(){
  console.log('http://127.0.0.1:'+this.address().port)
})
