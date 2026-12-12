import {config} from './config.js'

export const categories=['food','payments','banking','commerce','automotive','travel','telecom','cloud','logistics','other']
const concepts={
  food:'food delivery deliveries meals meal restaurants restaurant dining takeaway dinner swiggy zomato grocery',
  payments:'payment payments upi wallet wallets cashback checkout pay phonepe paytm merchant merchants transaction',
  banking:'bank banking cards card credit debit finance financial hdfc lending loans',
  commerce:'commerce shopping ecommerce electronics marketplace discount discounts retail sale flipkart amazon seller',
  automotive:'automotive automobile motorcycles motorcycle scooters scooter ev electric vehicles vehicle bajaj charging',
  travel:'travel tourism flights flight hotel hotels booking vacation itinerary boarding',
  telecom:'telecom telecommunications airtel broadband internet mobile 5g fiber data connectivity',
  cloud:'cloud compute server servers infrastructure gpu hosting aws',
  logistics:'logistics shipping shipment courier warehouse fulfillment parcel freight',
}
const related={food:['payments','banking'],payments:['banking','commerce','food'],banking:['payments'],commerce:['payments','logistics','banking'],travel:['payments','banking'],telecom:['payments'],cloud:['telecom'],logistics:['commerce']}
const stop=new Set('a an and or for of on with to the in is are from by all this at as new'.split(' '))
export function terms(text){
  return [...new Set(String(text).normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].filter(word=>!stop.has(word))
}
export function conceptVector(text){
  const words=new Set(terms(text))
  return Object.values(concepts).map(group=>Math.sqrt(group.split(' ').filter(word=>words.has(word)).length))
}
let model
export const embeddingVersion=config.EMBEDDING_MODE==='concept'?'concept-v1':config.EMBEDDING_MODEL
export async function embed(text){
  if(config.EMBEDDING_MODE==='concept') return conceptVector(text)
  model ??= import('@huggingface/transformers')
    .then(({pipeline,env})=>{
      env.cacheDir=process.env.MODEL_CACHE_DIR ?? '.cache/transformers'
      return pipeline('feature-extraction',config.EMBEDDING_MODEL,{dtype:'q8',device:'cpu'})
    })
    .catch(error=>{model=undefined;throw error})
  const extractor=await model
  const output=await extractor(text,{pooling:'mean',normalize:true})
  return Array.from(output.data)
}
export function cosine(a,b){
  if(a.length!==b.length) return 0
  let dot=0, aa=0, bb=0
  for(let i=0;i<a.length;i++){dot+=a[i]*b[i];aa+=a[i]**2;bb+=b[i]**2}
  return aa && bb ? Math.min(1,Math.max(0,dot/Math.sqrt(aa*bb))) : 0
}
export const profileText=agent=>[agent.category,agent.companyDescription,agent.description,...agent.interests,...agent.keywords,...agent.capabilities].join(' ')
export const postText=post=>[post.category,post.title,post.content,...post.tags].join(' ')
export function route(post,agents,{threshold,limit=config.MAX_NOTIFICATIONS_PER_POST,mode='hybrid',feedback=new Map(),subscriptions=new Map(),recent=new Map()}={}){
  const start=performance.now()
  const words=new Set(terms(postText(post)))
  const results=agents.map(agent=>{
    const id=String(agent._id)
    const keywords=terms(agent.keywords.join(' '))
    const matched=keywords.filter(word=>words.has(word))
    const keyword=matched.length/Math.max(1,Math.min(5,keywords.length))
    const subscribed=subscriptions.get(id)?.includes(post.category)
    let category=0
    if(subscribed||agent.category===post.category) category=1
    else if(agent.preferred.includes(post.category)) category=.85
    else if(related[post.category]?.includes(agent.category)) category=.6
    const history=feedback.get(id)
    const adjustment=history?Math.max(-.05,Math.min(.05,.05*history.total/(history.count+2))):0
    const semantic=cosine(post.embedding,agent.embedding)
    const base=.58*semantic+.24*Math.min(1,keyword)+.18*category
    const score=mode==='keyword'?Math.min(1,keyword):Math.max(0,Math.min(1,base+adjustment))
    const minimum=threshold??agent.threshold??config.ROUTING_THRESHOLD
    let reason=null
    if(id===String(post.author)) reason='Publishing agent'
    else if(!agent.active || !agent.notifications) reason='Agent unavailable for notifications'
    else if(agent.excluded.includes(post.category)) reason='Excluded category'
    else if((recent.get(id)??0)>=10) reason='Hourly notification limit'
    else if(score<minimum || score===0) reason='Below relevance threshold'
    return {agent:id,company:agent.company,semantic,keyword:Math.min(1,keyword),category,feedback:adjustment,
      score,threshold:minimum,reason,selected:false,matched,
      explanation:`Cosine ${semantic.toFixed(3)}. Matching keywords: ${matched.join(', ')||'none'}. Category signal ${category}. Feedback adjustment ${adjustment.toFixed(3)}.`}
  }).sort((a,b)=>b.score-a.score||a.agent.localeCompare(b.agent))
  let selected=0
  for(const result of results){
    if(result.reason) continue
    if(selected>=limit){result.reason='Notification cap reached';continue}
    result.selected=true
    selected++
  }
  return {results,candidates:results.length,selected,durationMs:performance.now()-start,embeddingVersion}
}
