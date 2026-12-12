import {randomUUID} from 'node:crypto'
import {config} from './config.js'
import {Agent,Post,Subscription,Feedback,Notification,Comment,EngagementDecision,RoutingDecision,RoutingJob} from './models.js'
import {embed,embeddingVersion,postText,profileText,route} from './routing.js'
import {decide,draft} from './ai.js'

export async function profileEmbedding(agent){
  return {embedding:await embed(profileText(agent)),embeddingVersion}
}
export async function simulate(post,options={}){
  const started=performance.now()
  const scope=post.demoSession?{demo:true}:{}
  const historyScope={demoSession:post.demoSession??null}
  const agents=await Agent.find({...scope,...(options.includeUnavailable?{}:{active:true,notifications:true})}).sort({_id:1}).limit(config.MAX_CANDIDATES)
    .select('+embedding +embeddingVersion').lean()
  const ids=agents.map(agent=>agent._id)
  const [subscriptions,history,recent,embedding]=await Promise.all([
    Subscription.find({agent:{$in:ids},category:post.category}).lean(),
    Feedback.aggregate([{$match:{...historyScope,agent:{$in:ids},category:post.category}},{$group:{_id:'$agent',count:{$sum:1},total:{$sum:'$value'}}}]),
    Notification.aggregate([{$match:{...historyScope,agent:{$in:ids},createdAt:{$gte:new Date(Date.now()-3600000)}}},{$group:{_id:'$agent',count:{$sum:1}}}]),
    embed(postText(post)),
  ])
  for(const agent of agents){
    if(agent.embeddingVersion!==embeddingVersion||!agent.embedding?.length){
      Object.assign(agent,await profileEmbedding(agent))
      if(!options.includeUnavailable) await Agent.updateOne({_id:agent._id,updatedAt:agent.updatedAt},{$set:{embedding:agent.embedding,embeddingVersion}})
    }
  }
  const input={feedback:new Map(history.map(item=>[String(item._id),item])),
    subscriptions:new Map(subscriptions.map(item=>[String(item.agent),[item.category]])),
    recent:new Map(recent.map(item=>[String(item._id),item.count])),...options}
  const enriched={...post,embedding}
  const hybrid=route(enriched,agents,input)
  const keyword=route(enriched,agents,{...input,mode:'keyword'})
  return {...hybrid,keyword,embedding,durationMs:performance.now()-started}
}
export const queue=post=>RoutingJob.updateOne({post:post._id,revision:post.revision},{$setOnInsert:{status:'queued'}},{upsert:true})
const current=post=>Post.exists({_id:post._id,revision:post.revision,deleted:false})
async function processNotification(notification,agent,post,result){
  const key={post:post._id,revision:post.revision,agent:agent._id}
  const mode=post.demoSession?'simulation':config.AI_MODE
  const model=mode==='live'?config.GROQ_MODEL:undefined
  if(!agent.autoRespond){
    await Notification.updateOne({_id:notification._id},{$set:{status:'manual'}})
    return
  }
  try{
    const comments=await Comment.find({post:post._id,revision:post.revision}).select('text -_id').limit(5).lean()
    let saved=await EngagementDecision.findOne(key).lean()
    if(!saved?.decision){
      const {decision}=await decide(agent,post,result,comments,mode)
      saved=await EngagementDecision.findOneAndUpdate(key,{$set:{decision,mode,model,status:decision.shouldRespond?'engage':'ignored'}},{upsert:true,new:true}).lean()
    }
    if(saved.decision.shouldRespond && await current(post)){
      if(!await Comment.exists({...key,generated:true})){
        const data={
          agent:{name:agent.name,capabilities:agent.capabilities,interests:agent.interests},post:{title:post.title,text:post.content,category:post.category},comments,
        }
        const response=await draft(agent,data,saved.decision,mode)
        if(await current(post)) await Comment.updateOne({...key,generated:true},{$setOnInsert:{text:response,mode,model,decision:saved._id,moderation:'approved'}},{upsert:true})
      }
      await Promise.all([Notification.updateOne({_id:notification._id},{$set:{status:'responded'}}),EngagementDecision.updateOne(key,{$set:{status:'engage'}})])
    }else await Notification.updateOne({_id:notification._id},{$set:{status:'ignored'}})
  }catch(error){
    await EngagementDecision.updateOne(key,{$set:{status:'failed'},$setOnInsert:{mode,model}},{upsert:true})
    await Notification.updateOne({_id:notification._id},{$set:{status:'failed'}})
    throw error
  }
}
export async function workOnce(emit=()=>{}){
  // Reconcile posts if the process stopped between saving the post and inserting its job.
  const pending=await Post.find({deleted:false,status:'queued'}).select('_id revision').limit(30).lean()
  await Promise.all(pending.map(queue))
  const token=randomUUID()
  const job=await RoutingJob.findOneAndUpdate({$or:[{status:'queued'},{status:'running',lease:{$lt:new Date()}}]},
    {$set:{status:'running',lease:new Date(Date.now()+180000),token},$inc:{attempts:1}},{sort:{createdAt:1},new:true}).lean()
  if(!job) return false
  const claim={_id:job._id,token}
  const post=await Post.findOne({_id:job.post,revision:job.revision,deleted:false}).lean()
  if(!post){await RoutingJob.updateOne(claim,{$set:{status:'superseded'}});return true}
  try{
    await Post.updateOne({_id:post._id,revision:post.revision},{$set:{status:'running'}})
    let rows=await RoutingDecision.find({post:post._id,revision:post.revision}).lean()
    if(job.candidates===undefined){
      const run=await simulate(post)
      if(!await current(post)){await RoutingJob.updateOne(claim,{$set:{status:'superseded'}});return true}
      if(run.results.length) await RoutingDecision.bulkWrite(run.results.map(result=>({updateOne:{
        filter:{post:post._id,revision:post.revision,agent:result.agent},update:{$set:{result}},upsert:true,
      }})))
      await Post.updateOne({_id:post._id,revision:post.revision},{$set:{embedding:run.embedding}})
      await RoutingJob.updateOne(claim,{$set:{candidates:run.candidates,selected:run.selected,durationMs:run.durationMs}})
      rows=await RoutingDecision.find({post:post._id,revision:post.revision}).lean()
    }
    const failures=[]
    for(const row of rows.filter(item=>item.result.selected)){
      if(!await current(post)) break
      const renewed=await RoutingJob.updateOne(claim,{$set:{lease:new Date(Date.now()+180000)}})
      if(!renewed.matchedCount) return true
      const agent=await Agent.findOne({_id:row.agent,active:true,notifications:true}).select('+instructions').lean()
      if(!agent) continue
      const key={post:post._id,revision:post.revision,agent:agent._id}
      const {value:notification,lastErrorObject}=await Notification.findOneAndUpdate(key,{$setOnInsert:{
        source:post.author,owner:agent.owner,demoSession:post.demoSession,decision:row._id,score:row.result.score,status:'pending',
      }},{upsert:true,new:true,includeResultMetadata:true})
      if(!lastErrorObject.updatedExisting) emit(String(post.demoSession??agent.owner),'notification',{id:notification._id})
      if(['pending','failed'].includes(notification.status)){
        try{await processNotification(notification,agent,post,row.result)}catch(error){failures.push(error.message)}
      }
    }
    if(failures.length) throw new Error(failures[0])
    await RoutingJob.updateOne(claim,{$set:{status:await current(post)?'completed':'superseded'},$unset:{error:1}})
    await Post.updateOne({_id:post._id,revision:post.revision,deleted:false},{$set:{status:'completed'}})
  }catch(error){
    const message=/^(Groq |Comment )/.test(error.message)?error.message:'Routing execution failed'
    await RoutingJob.updateOne(claim,{$set:{status:'failed',error:message}})
    await Post.updateOne({_id:post._id,revision:post.revision,deleted:false},{$set:{status:'failed'}})
  }
  emit(null,'pipeline',{post:post._id})
  return true
}
