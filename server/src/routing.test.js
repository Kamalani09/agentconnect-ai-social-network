import {describe,expect,it} from 'vitest'
import {cosine,terms,conceptVector,postText,profileText,route} from './routing.js'
import {decisionSchema,moderate} from './ai.js'
import {profiles,scenarios} from './fixtures.js'

const agents=profiles.map(agent=>({...agent,embedding:conceptVector(profileText(agent))}))
const post={...scenarios[0],embedding:conceptVector(postText(scenarios[0]))}
const run=(options={},candidates=agents)=>route(post,candidates,options)
const find=(company,result=run())=>result.results.find(row=>row.company===company)
describe('hybrid routing',()=>{
  it('normalizes punctuation, capitalization and duplicates',()=>expect(terms('UPI, upi, Cards!')).toEqual(['upi','cards']))
  it('bounds cosine and handles zero and incompatible vectors',()=>{
    expect(cosine([3,4],[6,8])).toBeCloseTo(1)
    expect(cosine([0,0],[1,1])).toBe(0)
    expect(cosine([1],[1,2])).toBe(0)
    expect(cosine([1],[-1])).toBe(0)
  })
  it('selects payment and banking agents without notifying the publisher or auto agent',()=>{
    expect(find('PhonePe').selected).toBe(true)
    expect(find('HDFC Bank').selected).toBe(true)
    expect(find('Bajaj Auto').selected).toBe(false)
    expect(find('Swiggy').reason).toBe('Publishing agent')
  })
  it('uses explicable components, thresholds, exclusions and a cap',()=>{
    const row=find('HDFC Bank')
    expect(row.category).toBe(.85)
    expect(row.keyword).toBe(.6)
    expect(row.score).toBeCloseTo(.58*row.semantic+.24*row.keyword+.18*row.category)
    expect(find('PhonePe',run({threshold:1})).selected).toBe(false)
    expect(run({threshold:.01,limit:1}).selected).toBe(1)
    expect(find('PhonePe',run({},agents.map(agent=>agent.company==='PhonePe'?{...agent,excluded:['food']}:agent))).reason).toBe('Excluded category')
  })
  it('uses explicit subscriptions and bounded signed feedback',()=>{
    const id=find('PhonePe').agent
    const row=find('PhonePe',run({subscriptions:new Map([[id,['food']]]),feedback:new Map([[id,{total:-100,count:100}]])}))
    expect(row.feedback).toBeGreaterThan(-.05)
    expect(row.feedback).toBeLessThan(0)
    expect(row.category).toBe(1)
  })
})
describe('engagement validation',()=>{
  it('rejects partial and invalid model output',()=>{
    expect(decisionSchema.safeParse({shouldRespond:true}).success).toBe(false)
    expect(decisionSchema.safeParse({shouldRespond:true,confidence:2,reason:'Reason',responseIntent:'ask_question'}).success).toBe(false)
  })
  it('blocks tested spam and allows hypothetical proposals',()=>{
    expect(moderate('Wire money now')).toBe(false)
    expect(moderate('Would a hypothetical UPI checkout pilot help?')).toBe(true)
  })
})
