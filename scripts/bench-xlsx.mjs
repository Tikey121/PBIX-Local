import { tableXlsx } from '../dist/xlsx.js'
import { EN } from '../dist/strings.js'
import { writeFileSync } from 'node:fs'
const n = +process.argv[2]
const headers = ['Id', 'Location','Risk','Units','Revenue']
const data = { groups: headers.map(label=>({label})), measures:[], rows:Array.from({length:n},(_,i)=>[i,'City '+i%500,i%3?'High':'Low',i%100, i*0.23]),extra:{} }
const start=performance.now()
const x = await tableXlsx({data,order:headers,formatOf:()=>undefined,refOf:()=>'',metadata:{source:'synthetic.pbix',page:'Scale',visual:'Export',picks:[],filters:[],truncated:false},strings:EN})
const ms=Math.round(performance.now()-start)
console.log(JSON.stringify({n,ms,peakMiB:Math.round(process.resourceUsage().maxRSS/1024),bytes:x.size}))
if(process.argv[3])writeFileSync(process.argv[3],Buffer.from(await x.arrayBuffer()))
