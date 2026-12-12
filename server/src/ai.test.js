import {afterEach,expect,it,vi} from 'vitest'
import {decide,draft} from './ai.js'
import {config} from './config.js'
import {profiles,scenarios} from './fixtures.js'

const agent=profiles.find(row=>row.company==='PhonePe')
const post=scenarios[0]
const result={score:.7,matched:['upi']}
const originalKey=config.GROQ_API_KEY
afterEach(()=>{
  config.GROQ_API_KEY=originalKey
  vi.unstubAllGlobals()
})
function reply(payload){
  return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(payload)}}]}),{status:200})
}
it('retries transient provider errors and validates a separate generated reply',async()=>{
  config.GROQ_API_KEY='unit-test-placeholder'
  const fetch=vi.fn()
    .mockResolvedValueOnce(new Response(null,{status:429}))
    .mockResolvedValueOnce(reply({shouldRespond:true,confidence:.8,reason:'Overlapping checkout interests',responseIntent:'ask_question'}))
    .mockResolvedValueOnce(reply({text:'Would an opt-in checkout pilot be useful?'}))
  vi.stubGlobal('fetch',fetch)
  const {decision,data}=await decide(agent,post,result,[],'live')
  expect(decision.shouldRespond).toBe(true)
  expect(await draft(agent,data,decision,'live')).toContain('Hypothetical proposal')
  expect(fetch).toHaveBeenCalledTimes(3)
})
it('rejects malformed decision data and generated financial claims',async()=>{
  config.GROQ_API_KEY='unit-test-placeholder'
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(reply({shouldRespond:true}))
    .mockResolvedValueOnce(reply({text:'We guarantee a $50 reward.'})))
  await expect(decide(agent,post,result,[],'live')).rejects.toThrow('invalid output')
  await expect(draft(agent,{post},{responseIntent:'ask_question'},'live')).rejects.toThrow('moderation')
})
