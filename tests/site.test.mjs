import test from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync,readFileSync} from 'node:fs'

const source=new URL('../src/',import.meta.url),folders=readdirSync(new URL('../public/',import.meta.url),{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>e.name)
test('no file address assumes the site sits at the root of its server',()=>{
  const fixed=new RegExp('[\'"`]/('+folders.join('|')+')/')
  const wrong=readdirSync(source,{recursive:true}).filter(f=>/\.(js|css)$/.test(f)&&fixed.test(readFileSync(new URL(f,source),'utf8')))
  assert.deepEqual(wrong,[])
})
