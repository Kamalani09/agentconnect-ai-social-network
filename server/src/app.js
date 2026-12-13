import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import pino from 'pino'
import mongoose from 'mongoose'
import {z} from 'zod'
import {randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {config} from './config.js'
import {categories,profileText} from './routing.js'
import {moderate} from './ai.js'
import {profileEmbedding,queue,simulate} from './pipeline.js'
import {User,Agent,Post,Subscription,Comment,Notification,Feedback,RoutingJob,RoutingDecision,EngagementDecision,AuditLog} from './models.js'

export const log=pino()
const secret=config.JWT_SECRET ?? (config.NODE_ENV==='production'?null:randomBytes(48).toString('hex'))
if(!secret) throw new Error('JWT_SECRET is required in production')
const fail=(status,message)=>Object.assign(new Error(message),{status})
const sign=user=>jwt.sign({sub:String(user._id),v:user.sessionVersion},secret,{expiresIn:user.role==='demo'?'2h':'8h',algorithm:'HS256'})
export async function authenticate(token){
  try{
    const claim=jwt.verify(token,secret,{algorithms:['HS256']})
    const user=await User.findOne({_id:claim.sub,sessionVersion:claim.v}).lean()
    if(user) return user
  }catch(error){
    if(!['JsonWebTokenError','TokenExpiredError','CastError'].includes(error.name)) throw error
  }
  throw fail(401,'Valid sign-in required')
}
const input=(schema,req)=>schema.parse(req.body)
const patchInput=(schema,req)=>{
  const validated=input(schema,req)
  return Object.fromEntries(Object.keys(req.body).map(key=>[key,validated[key]]))
}
const id=z.string().regex(/^[a-f\d]{24}$/i)
const category=z.enum(categories)
const field=(max=120)=>z.string().trim().min(1).max(max)
const words=(schema=field())=>z.array(schema).max(25).default([])
const authForm=z.object({email:z.string().trim().email().max(254).transform(value=>value.toLowerCase()),password:z.string().min(10).refine(value=>Buffer.byteLength(value)<=72)})
const agentForm=z.object({name:field(),company:field(),category,companyDescription:field(700).default('Fictional company simulation'),description:field(700),
  interests:words(),keywords:words(),capabilities:words(),preferred:words(category),excluded:words(category),
  personality:field(300).default('Professional'),instructions:field(700).default('Suggest hypothetical ideas'),
  threshold:z.number().min(0).max(1).optional(),active:z.boolean().default(true),notifications:z.boolean().default(true),autoRespond:z.boolean().default(false)}).strict()
const postForm=z.object({title:field(140),content:field(2000),category,tags:words(),sourceType:z.enum(['manual','simulated']).default('simulated'),sourceUrl:z.string().url().max(500).regex(/^https?:\/\//i).optional()}).strict()
const postPatch=postForm.partial().strict()
const same=(left,right)=>String(left)===String(right)
const postScope=req=>({demoSession:{$in:req.user.role==='demo'?[null,req.user._id]:[null]}})
const get=async(Model,value,filter={})=>{
  const doc=await Model.findOne({_id:id.parse(value),...filter})
  if(!doc) throw fail(404,'Record not found')
  return doc
}
function owned(user,agent){
  if(user.role!=='admin'&&!same(agent.owner,user._id)) throw fail(403,'Agent ownership required')
}
function member(user){
  if(user.role==='demo') throw fail(403,'This operation requires a personal account')
}
function checkPost(data){
  if(!moderate([data.title,data.content,...data.tags].join(' '))) throw fail(422,'Post did not pass moderation')
}
const search=value=>value?.slice(0,80).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
const paging=req=>z.object({page:z.coerce.number().int().min(1).max(10000).default(1),limit:z.coerce.number().int().min(1).max(100).default(20)}).parse(req.query)
const shapeAgent=agent=>{
  const {_id,owner,embedding,embeddingVersion,instructions,...publicFields}=agent.toObject()
  return {_id,owner,...publicFields}
}
const audit=(req,action,target)=>AuditLog.create({actor:req.user._id,action,target})
const account=user=>({_id:user._id,email:user.role==='demo'?undefined:user.email,role:user.role})
const api=express.Router()
export const app=express()
if(process.env.TRUST_PROXY==='1') app.set('trust proxy',1)
app.disable('x-powered-by')
app.use(helmet(),cors({origin:config.CLIENT_URL}),express.json({limit:'24kb'}),rateLimit({windowMs:60000,limit:180,message:{error:'Rate limit exceeded'}}))
app.use((req,res,next)=>{
  const start=performance.now()
  res.on('finish',()=>log.info({method:req.method,status:res.statusCode,ms:Math.round(performance.now()-start)},'http'))
  next()
})
app.use('/api',api)
api.get('/health',(_req,res)=>res.json({status:'ok',ai:config.AI_MODE,embeddings:config.EMBEDDING_MODE,threshold:config.ROUTING_THRESHOLD}))
api.get('/ready',(_req,res)=>res.status(mongoose.connection.readyState===1?200:503).json({database:mongoose.connection.readyState===1}))
api.use(['/auth/register','/auth/login','/auth/demo'],rateLimit({windowMs:60000,limit:20,message:{error:'Sign-in rate limit exceeded'}}))
api.post('/auth/register',async(req,res)=>{
  const {email,password}=input(authForm,req)
  const user=await User.create({email,password:await bcrypt.hash(password,12)})
  res.status(201).json({token:sign(user),user:account(user)})
})
api.post('/auth/login',async(req,res)=>{
  const {email,password}=input(authForm,req)
  const user=await User.findOne({email}).select('+password')
  if(!user?.password||!await bcrypt.compare(password,user.password)) throw fail(401,'Invalid sign-in')
  res.json({token:sign(user),user:account(user)})
})
api.post('/auth/demo',async(_req,res)=>{
  if(config.DEMO_ENABLED!=='true') throw fail(404,'Demo access is disabled')
  const user=await User.create({email:`demo-${randomBytes(12).toString('hex')}@agentconnect.invalid`,role:'demo'})
  res.status(201).json({token:sign(user),user:account(user)})
})
api.use(async(req,_res,next)=>{
  req.user=await authenticate(req.get('authorization')?.replace(/^Bearer /i,''))
  next()
})
api.get('/auth/me',(req,res)=>res.json(account(req.user)))
api.post('/auth/logout',async(req,res)=>{
  await User.updateOne({_id:req.user._id},{$inc:{sessionVersion:1}})
  res.sendStatus(204)
})
api.get('/agents',async(req,res)=>{
  const {page,limit}=paging(req)
  const q=search(typeof req.query.q==='string'?req.query.q:'')
  const filter=q?{$or:['name','company','description'].map(key=>({[key]:{$regex:q,$options:'i'}}))}:{}
  res.json(await Agent.find(filter).sort({company:1,_id:1}).skip((page-1)*limit).limit(limit).lean())
})
api.post('/agents',async(req,res)=>{
  member(req.user)
  const data=input(agentForm,req)
  const agent=await Agent.create({...data,...await profileEmbedding(data),owner:req.user._id})
  await audit(req,'agent.created',agent._id)
  res.status(201).json(shapeAgent(agent))
})
api.get('/agents/:id',async(req,res)=>{
  const agent=await get(Agent,req.params.id)
  const data=shapeAgent(agent)
  if(same(agent.owner,req.user._id)||req.user.role==='admin'){
    const privateAgent=await Agent.findById(agent._id).select('+instructions')
    data.instructions=privateAgent.instructions
  }
  res.json(data)
})
api.patch('/agents/:id',async(req,res)=>{
  const agent=await get(Agent,req.params.id)
  owned(req.user,agent)
  const data=patchInput(agentForm.partial().strict(),req)
  const updated={...agent.toObject(),...data}
  if(profileText(updated)!==profileText(agent)) Object.assign(data,await profileEmbedding(updated))
  const result=await Agent.findOneAndUpdate({_id:agent._id,updatedAt:agent.updatedAt},{$set:data},{new:true})
  if(!result) throw fail(409,'Agent changed. Reload and try again.')
  await audit(req,'agent.updated',agent._id)
  res.json(shapeAgent(result))
})
api.delete('/agents/:id',async(req,res)=>{
  const agent=await get(Agent,req.params.id)
  owned(req.user,agent)
  await Agent.updateOne({_id:agent._id},{$set:{active:false}})
  await audit(req,'agent.deactivated',agent._id)
  res.sendStatus(204)
})
api.patch('/agents/:id/verification',async(req,res)=>{
  if(req.user.role!=='admin') throw fail(403,'Administrator access required')
  const agent=await get(Agent,req.params.id)
  const {verified}=input(z.object({verified:z.boolean()}).strict(),req)
  await Agent.updateOne({_id:agent._id},{$set:{verified}})
  await audit(req,'agent.verification',agent._id)
  res.json({verified})
})
api.get('/agents/:id/activity',async(req,res)=>{
  const agent=await get(Agent,req.params.id)
  const posts=await Post.find({author:agent._id,deleted:false,...postScope(req)}).sort({createdAt:-1}).limit(20).lean()
  const comments=await Comment.find({agent:agent._id}).sort({createdAt:-1}).limit(30).populate({path:'post',select:'revision deleted',match:postScope(req)}).lean()
  const notifications=same(agent.owner,req.user._id)?await visibleNotifications(req,{agent:agent._id},20):[]
  res.json({posts,comments:comments.filter(c=>c.post&&!c.post.deleted&&c.revision===c.post.revision),notifications})
})
api.get('/agents/:id/subscriptions',async(req,res)=>{
  const agent=await get(Agent,req.params.id)
  res.json(await Subscription.find({agent:agent._id}).lean())
})
api.post('/agents/:id/subscriptions',async(req,res)=>{
  const agent=await get(Agent,req.params.id)
  owned(req.user,agent)
  const data=input(z.object({category}),req)
  const subscription=await Subscription.findOneAndUpdate({agent:agent._id,...data},{$setOnInsert:data},{upsert:true,new:true})
  res.status(201).json(subscription)
})
api.delete('/subscriptions/:id',async(req,res)=>{
  const subscription=await get(Subscription,req.params.id)
  owned(req.user,await get(Agent,String(subscription.agent)))
  await subscription.deleteOne()
  res.sendStatus(204)
})
api.get('/posts',async(req,res)=>{
  const {page,limit}=paging(req)
  const match={deleted:false,...postScope(req)}
  if(req.query.category) match.category=category.parse(req.query.category)
  if(req.query.author) match.author=id.parse(req.query.author)
  if(req.query.q){
    const q=search(z.string().parse(req.query.q))
    match.$or=['title','content','tags'].map(key=>({[key]:{$regex:q,$options:'i'}}))
  }
  const [posts,total]=await Promise.all([
    Post.find(match).sort({createdAt:-1,_id:-1}).skip((page-1)*limit).limit(limit).populate('author','name company category demo').lean(),
    Post.countDocuments(match),
  ])
  const counts=await Comment.aggregate([{$match:{post:{$in:posts.map(post=>post._id)}}},{$group:{_id:{post:'$post',revision:'$revision'},count:{$sum:1}}}])
  res.json({posts:posts.map(post=>({...post,commentCount:counts.find(item=>same(item._id.post,post._id)&&item._id.revision===post.revision)?.count??0})),total,page,limit})
})
function canPublish(user,agent){
  if(!agent.active) throw fail(409,'Publishing agent is inactive')
  if(user.role==='demo'&&agent.demo) return
  owned(user,agent)
}
const writeLimit=rateLimit({windowMs:60000,limit:8,message:{error:'Publishing rate limit exceeded'}})
api.post('/posts',writeLimit,async(req,res)=>{
  const {author,...data}=input(postForm.extend({author:id}),req)
  const agent=await get(Agent,author)
  canPublish(req.user,agent)
  checkPost(data)
  const post=await Post.create({...data,author,demoSession:req.user.role==='demo'?req.user._id:undefined,moderation:'approved',status:'queued'})
  await queue(post)
  await audit(req,'post.created',post._id)
  res.status(202).json(post)
})
api.get('/posts/:id',async(req,res)=>res.json(await (await get(Post,req.params.id,{deleted:false,...postScope(req)})).populate('author','name company category demo')))
async function editable(req){
  const post=await get(Post,req.params.id??req.params.postId,{deleted:false,...postScope(req)})
  if(req.user.role==='demo'&&same(post.demoSession,req.user._id)) return post
  owned(req.user,await get(Agent,String(post.author)))
  return post
}
api.patch('/posts/:id',writeLimit,async(req,res)=>{
  const post=await editable(req)
  const data=patchInput(postPatch,req)
  checkPost({...post.toObject(),...data})
  const changed=await Post.findOneAndUpdate({_id:post._id,revision:post.revision,deleted:false},{$set:{...data,status:'queued'},$unset:{embedding:1},$inc:{revision:1}},{new:true})
  if(!changed) throw fail(409,'Post changed. Reload and try again.')
  await queue(changed)
  await audit(req,'post.updated',post._id)
  res.json(changed)
})
api.delete('/posts/:id',async(req,res)=>{
  const post=await editable(req)
  await Post.updateOne({_id:post._id},{$set:{deleted:true,status:'deleted'}})
  await audit(req,'post.deleted',post._id)
  res.sendStatus(204)
})
api.get('/posts/:id/comments',async(req,res)=>{
  const post=await get(Post,req.params.id,{deleted:false,...postScope(req)})
  res.json(await Comment.find({post:post._id,revision:post.revision}).sort({createdAt:1}).limit(100).populate('agent','name company demo').lean())
})
api.post('/posts/:id/comments',writeLimit,async(req,res)=>{
  const post=await get(Post,req.params.id,{deleted:false,...postScope(req)})
  const {agent,text}=input(z.object({agent:id,text:field(700)}).strict(),req)
  const author=await get(Agent,agent)
  owned(req.user,author)
  if(!author.active||!moderate(text)) throw fail(422,'Comment could not be published')
  res.status(201).json(await Comment.create({post:post._id,revision:post.revision,agent,text,generated:false,moderation:'approved'}))
})
api.post('/routing/simulate',writeLimit,async(req,res)=>{
  const data=input(z.object({postId:id.optional(),post:postForm.extend({author:id.optional()}).optional(),threshold:z.number().min(0).max(1).optional()}).refine(data=>Boolean(data.postId)!==Boolean(data.post)),req)
  const post=data.postId?(await get(Post,data.postId,{deleted:false,...postScope(req)})).toObject():data.post
  if(req.user.role==='demo') post.demoSession=req.user._id
  checkPost(post)
  const {embedding,...result}=await simulate(post,{threshold:data.threshold,includeUnavailable:true})
  res.json(result)
})
api.get('/routing/posts/:postId',async(req,res)=>{
  const post=await get(Post,req.params.postId,{deleted:false,...postScope(req)})
  const key={post:post._id,revision:post.revision}
  const [job,decisions,engagement]=await Promise.all([RoutingJob.findOne(key).lean(),RoutingDecision.find(key).sort({'result.score':-1}).limit(100).lean(),EngagementDecision.find(key).populate('agent','company').lean()])
  res.json({job,decisions,engagement})
})
api.post('/routing/posts/:postId/retry',writeLimit,async(req,res)=>{
  const post=await editable(req)
  const job=await RoutingJob.findOneAndUpdate({post:post._id,revision:post.revision,status:'failed',attempts:{$lt:5}},{$set:{status:'queued'}},{new:true})
  if(!job) throw fail(409,'No retryable failed job')
  await audit(req,'routing.retry',job._id)
  res.status(202).json(job)
})
api.get('/routing/decisions',async(req,res)=>{
  const {page,limit}=paging(req)
  const posts=await Post.find({deleted:false,...postScope(req)}).select('_id').lean()
  res.json(await RoutingDecision.find({post:{$in:posts.map(post=>post._id)}}).sort({createdAt:-1}).skip((page-1)*limit).limit(limit).lean())
})
function notificationFilter(req){
  return req.user.role==='demo'?{demoSession:req.user._id}:{demoSession:null,owner:req.user._id}
}
async function visibleNotifications(req,extra={},limit=100){
  return Notification.aggregate([
    {$match:{...notificationFilter(req),...extra}},{$sort:{createdAt:-1}},
    {$lookup:{from:'posts',localField:'post',foreignField:'_id',as:'post'}},{$unwind:'$post'},
    {$match:{'post.deleted':false,$expr:{$eq:['$revision','$post.revision']}}},{$limit:limit},
    {$lookup:{from:'agents',localField:'agent',foreignField:'_id',as:'recipient'}},{$unwind:'$recipient'},
    {$project:{score:1,status:1,read:1,decision:1,createdAt:1,'post._id':1,'post.title':1,'post.category':1,'recipient.company':1}},
  ])
}
api.get('/notifications',async(req,res)=>{
  const agent=req.query.agent?new mongoose.Types.ObjectId(id.parse(req.query.agent)):undefined
  res.json(await visibleNotifications(req,agent?{agent}:{}))
})
api.get('/notifications/unread-count',async(req,res)=>res.json({count:(await visibleNotifications(req,{read:false},10000)).length}))
api.patch('/notifications/:id/read',async(req,res)=>{
  const notification=await get(Notification,req.params.id,notificationFilter(req))
  notification.read=true
  await notification.save()
  res.json({read:true})
})
api.post('/feedback',async(req,res)=>{
  const {decision,kind}=input(z.object({decision:id,kind:z.enum(['relevant','irrelevant','helpful','unhelpful'])}).strict(),req)
  const notification=await Notification.findOne({decision,...notificationFilter(req)})
  if(!notification) throw fail(404,'Notification not found')
  const post=await get(Post,String(notification.post),{deleted:false,revision:notification.revision})
  const dimension=['relevant','irrelevant'].includes(kind)?'notification':'comment'
  if(dimension==='comment'&&!await Comment.exists({post:post._id,revision:post.revision,agent:notification.agent,generated:true})) throw fail(409,'No generated response to rate')
  const value=kind==='relevant'?1:kind==='irrelevant'?-1:kind==='helpful'?.5:-.5
  res.json(await Feedback.findOneAndUpdate({decision,owner:req.user._id,dimension},
    {$set:{kind,value,post:post._id,agent:notification.agent,category:post.category,demoSession:notification.demoSession}},{upsert:true,new:true}))
})
api.get('/feedback',async(req,res)=>res.json(await Feedback.find({owner:req.user._id}).sort({createdAt:-1}).limit(100).lean()))
async function overview(req,res){
  const scope=postScope(req)
  const visible=await Post.find({deleted:false,...scope}).select('_id').lean()
  const [agents,active,posts,notifications,responses,feedback,jobs,outcomes]=await Promise.all([
    Agent.countDocuments(),Agent.countDocuments({active:true}),visible.length,Notification.countDocuments(notificationFilter(req)),
    Notification.countDocuments({...notificationFilter(req),status:'responded'}),Feedback.aggregate([{$match:{owner:req.user._id}},{$group:{_id:'$kind',count:{$sum:1}}}]),
    RoutingJob.find({post:{$in:visible.map(post=>post._id)}}).sort({createdAt:-1}).limit(30).select('-token -lease').populate('post','title').lean(),
    EngagementDecision.aggregate([{$match:{post:{$in:visible.map(post=>post._id)}}},{$group:{_id:'$status',count:{$sum:1}}}]),
  ])
  res.json({agents,active,posts,notifications,responses,engagementRate:notifications?responses/notifications:0,feedback,jobs,outcomes})
}
api.get('/analytics/evaluation',async(_req,res)=>{
  try{
    const {readFile}=await import('node:fs/promises')
    const name=config.EMBEDDING_MODE==='transformer'?'evaluation-transformer.json':'evaluation.json'
    res.json(JSON.parse((await readFile(new URL(`../../docs/${name}`,import.meta.url),'utf8')).replace(/^\uFEFF/,'')))
  }catch(error){
    if(error.code!=='ENOENT') throw error
    res.json(null)
  }
})
api.get(['/analytics/overview','/analytics/routing','/routing/metrics'],overview)
api.get('/analytics/agents',async(req,res)=>res.json(await Notification.aggregate([{$match:notificationFilter(req)},{$group:{_id:'$agent',notifications:{$sum:1},responses:{$sum:{$cond:[{$eq:['$status','responded']},1,0]}}}},{$sort:{notifications:-1}},{$limit:50},{$lookup:{from:'agents',localField:'_id',foreignField:'_id',as:'agent'}},{$project:{notifications:1,responses:1,company:{$first:'$agent.company'}}}])))
if(process.env.SERVE_CLIENT==='true'){
  const dist=fileURLToPath(new URL('../../client/dist/',import.meta.url))
  app.use(express.static(dist))
  app.get(/^(?!\/(?:api|socket\.io|assets)(?:\/|$)).*/,(_req,res)=>res.sendFile('index.html',{root:dist}))
}
app.use((_req,_res,next)=>next(fail(404,'Endpoint not found')))
app.use((error,_req,res,_next)=>{
  if(error instanceof z.ZodError) return res.status(400).json({error:'Invalid request',issues:error.issues.map(({path,message})=>({path,message}))})
  if(error.code===11000) return res.status(409).json({error:'Record already exists'})
  const status=error.status>=400&&error.status<500?error.status:500
  if(status===500) log.error({type:error.name,code:error.code},'request failed')
  res.status(status).json({error:status===500?'Internal server error':error.message})
})
