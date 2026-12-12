import {profiles,scenarios} from './fixtures.js'
import {embed,embeddingVersion,profileText,postText,route} from './routing.js'
import {moderate} from './ai.js'
import {writeFile} from 'node:fs/promises'
import {config} from './config.js'

const agents=await Promise.all(profiles.map(async agent=>({...agent,embedding:await embed(profileText(agent))})))
const report={embedding:embeddingVersion,threshold:config.ROUTING_THRESHOLD,scenarios:scenarios.length}
for(const mode of ['keyword','hybrid']){
  const times=[]
  let tp=0,fp=0,fn=0,tn=0
  const errors=[]
  for(const post of scenarios){
    const start=performance.now()
    const result=moderate(postText(post))?route({...post,embedding:mode==='hybrid'?await embed(postText(post)):[]},agents,{mode}):{results:[]}
    const selected=new Set(result.results.filter(row=>row.selected).map(row=>row.company))
    times.push(performance.now()-start)
    const extra=[],missed=[]
    for(const agent of agents){
      if(agent._id===post.author) continue
      const expected=post.expected.includes(agent.company)
      const actual=selected.has(agent.company)
      if(expected&&actual) tp++
      else if(expected){fn++;missed.push(agent.company)}
      else if(actual){fp++;extra.push(agent.company)}
      else tn++
    }
    if(extra.length||missed.length) errors.push({post:post.title,extra,missed})
  }
  const precision=tp/(tp+fp||1),recall=tp/(tp+fn||1)
  times.sort((a,b)=>a-b)
  report[mode]={tp,fp,fn,tn,precision,recall,f1:2*precision*recall/(precision+recall||1),p50Ms:times[Math.floor(times.length*.5)],p95Ms:times[Math.ceil(times.length*.95)-1],errors}
}
const output=JSON.stringify(report,null,2)+'\n'
if(process.argv[2]) await writeFile(process.argv[2],output)
console.log(output)
