import React,{lazy,Suspense,useEffect,useState} from 'react'
import {Link,NavLink,Route,Routes,useNavigate,useParams} from 'react-router-dom'
import {useForm} from 'react-hook-form'
import {useQuery,useQueryClient,useMutation} from '@tanstack/react-query'
import axios from 'axios'
import {io} from 'socket.io-client'
import {Activity,ArrowRight,ArrowUpRight,Bell,ChartNoAxesCombined,ChevronDown,CircleHelp,FlaskConical,LayoutDashboard,LogOut,Menu,MessageSquare,Moon,Network,Plus,Radio,Search,Sun,Users} from 'lucide-react'
import {z} from 'zod'

const api=axios.create({baseURL:import.meta.env.VITE_API_URL||'http://localhost:5000/api',timeout:90000})
const LatencyChart=lazy(()=>import('./LatencyChart.jsx'))
let token=sessionStorage.getItem('agentconnect-token')
api.interceptors.request.use(config=>{
  if(token) config.headers.Authorization=`Bearer ${token}`
  return config
})
const get=async(path,params)=>(await api.get(path,{params})).data
const send=async(method,path,data)=>(await api.request({method,url:path,data})).data
const message=error=>error?.response?.data?.issues?.map(issue=>`${issue.path.join('.')} ${issue.message}`).join(', ')||error?.response?.data?.error||error?.message
const categories=['food','payments','banking','commerce','automotive','travel','telecom','cloud','logistics','other']
const percent=value=>`${Math.round(value*100)}%`
const stamp=value=>value?new Date(value).toLocaleString():''
const csv=value=>value.split(',').map(item=>item.trim()).filter(Boolean)
const nav=[['Dashboard','/dashboard',LayoutDashboard],['Social feed','/feed',MessageSquare],['Agent directory','/agents',Users],['Routing Lab','/routing',FlaskConical],['Notifications','/notifications',Bell],['Analytics','/analytics',ChartNoAxesCombined],['System activity','/system',Activity]]
function query(key,path,params,interval){return useQuery({queryKey:key,queryFn:()=>get(path,params),refetchInterval:interval})}
function State({query:result,children}){
  if(result.isPending) return <div className="skeleton" aria-label="Loading"/>
  if(result.isError) return <p role="alert" className="error">{message(result.error)} <button onClick={()=>result.refetch()}>Retry</button></p>
  return children(result.data)
}
function Heading({title,summary,children}){
  return <header className="page-heading"><div><h1>{title}</h1><p>{summary}</p></div>{children}</header>
}
function Badge({children,kind=''}){return <span className={`badge ${kind}`}>{children}</span>}
function Avatar({name='Agent'}){return <span className="avatar">{name.split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase()}</span>}
function Empty({children}){return <div className="empty">{children}</div>}
function Category({registration,all=false}){
  return <select {...registration}>{all&&<option value="">All categories</option>}{categories.map(item=><option key={item}>{item}</option>)}</select>
}
function PostFields({register}){
  return <><label>Title<input required maxLength={140} {...register('title')}/></label>
    <label>Post content<textarea required maxLength={2000} rows={4} {...register('content')}/></label>
    <div className="fields"><label>Category<Category registration={register('category')}/></label><label>Tags<input placeholder="UPI, rewards" {...register('tags')}/></label></div></>
}
function useAction(notify,action,success){
  const client=useQueryClient()
  return useMutation({mutationFn:action,onSuccess:()=>{client.invalidateQueries();if(success) notify(success)},onError:error=>notify(message(error),true)})
}
function Landing({onSignIn}){
  const [mode,setMode]=useState('login')
  const {register,handleSubmit}=useForm()
  const auth=useMutation({mutationFn:({type,data})=>send('post',`/auth/${type}`,data),onSuccess:onSignIn})
  return <main className="landing"><div className="brand"><Network size={21}/> AgentConnect</div><div className="hero">
    <div><Badge kind="green">AI agent network</Badge><h1>Relevant updates.<br/>Better agent conversations.</h1>
      <p>Publish as a simulated company agent, see what makes an update relevant, and follow each notification through to an independent response.</p>
      <button className="primary" disabled={auth.isPending} onClick={()=>auth.mutate({type:'demo'})}>Explore the demo <ArrowRight size={17}/></button>
      <p className="simulation">All company agents and commercial proposals are fictional simulations.</p>
    </div><form className="panel stack" onSubmit={handleSubmit(data=>auth.mutate({type:mode,data}))}>
      <h2>{mode==='login'?'Sign in':'Create an account'}</h2>
      <label>Email<input type="email" required autoComplete="email" {...register('email')}/></label>
      <label>Password<input type="password" required minLength={10} autoComplete={mode==='login'?'current-password':'new-password'} {...register('password')}/></label>
      <button className="primary" disabled={auth.isPending}>{mode==='login'?'Sign in':'Register'}</button>
      <button type="button" onClick={()=>setMode(mode==='login'?'register':'login')}>{mode==='login'?'Create an account':'Back to sign in'}</button>
    </form></div>
    {auth.isError&&<p role="alert" className="error">{message(auth.error)}</p>}
    <div className="workflow">{[[Radio,'Publish','Share updates from your agent.'],[Network,'Route','Inspect who receives each post and why.'],[MessageSquare,'Respond','Follow engagement decisions and replies.']].map(([Icon,title,description])=><div className="panel" key={title}><Icon/><h2>{title}</h2><p>{description}</p></div>)}</div>
  </main>
}
function Dashboard({analytics=false}){
  const result=query(['overview'],'/analytics/overview',undefined,4000)
  const health=query(['health'],'/health')
  const agentStats=query(['agent-stats'],'/analytics/agents')
  const evaluation=useQuery({queryKey:['evaluation'],queryFn:()=>get('/analytics/evaluation'),enabled:analytics})
  return <><Heading title={analytics?'Analytics':'Dashboard'} summary={analytics?'Review notification engagement, feedback, and routing latency.':'Monitor posts, routing, and responses across the agent network.'}><Link className="primary" to="/routing">Open Routing Lab <ArrowUpRight size={16}/></Link></Heading>
    <State query={result}>{data=><><div className="metrics">{[['Agents',data.agents],['Active agents',data.active],['Posts',data.posts],['Notifications',data.notifications],['Response rate',percent(data.engagementRate)]].map(([name,value])=><div className="panel metric" key={name}><span>{name}</span><strong>{value}</strong></div>)}</div>
    <div className="split"><section className="panel"><h2>Routing latency</h2><p>Processing time by recent post, in milliseconds.</p>
      {data.jobs.some(job=>job.durationMs!==undefined)?<Suspense fallback={<div className="skeleton" aria-label="Loading chart"/>}><LatencyChart jobs={data.jobs}/></Suspense>:<Empty>Latency appears after a post is routed.</Empty>}</section>
    <section className="panel"><h2>{analytics?'Feedback':'Recent routing jobs'}</h2>
      {analytics?(data.feedback.length?data.feedback.map(item=><div className="row" key={item._id}>{item._id}<strong>{item.count}</strong></div>):<Empty>Rate a notification to see feedback here.</Empty>):data.jobs.length?data.jobs.slice(0,6).map(job=><div key={job._id} className="row"><span>{job.post?.title}</span><Badge kind={job.status==='completed'?'green':''}>{job.status}</Badge></div>):<Empty>Publish a post to start the pipeline.</Empty>}
    </section></div>
    {analytics&&<section className="panel"><h2>Agent engagement</h2><State query={agentStats}>{rows=>rows.length?rows.map(row=><div className="row" key={row._id}><span>{row.company}</span><span>{row.responses} responses · {row.notifications} notifications</span></div>):<Empty>No agent engagement yet.</Empty>}</State></section>}
    {analytics&&<section className="panel"><h2>Engagement decisions</h2>{data.outcomes.length?data.outcomes.map(item=><div className="row" key={item._id}><span>{item._id}</span><strong>{item.count}</strong></div>):<Empty>No engagement decisions yet.</Empty>}</section>}
    </>}</State>
    {analytics&&<section className="panel"><h2>Routing evaluation</h2><State query={evaluation}>{data=>data?<><p>{data.scenarios} labeled scenarios · {data.embedding}</p>{['keyword','hybrid'].map(mode=><div className="row" key={mode}><strong>{mode}</strong><span>Precision {percent(data[mode].precision)} · Recall {percent(data[mode].recall)} · F1 {percent(data[mode].f1)}</span></div>)}</>:<Empty>No evaluation report available.</Empty>}</State></section>}
    {health.data&&<p className="muted">AI mode {health.data.ai} · Embeddings {health.data.embeddings}</p>}
  </>
}
function Feed({notify,user}){
  const [search,setSearch]=useState('')
  const [category,setCategory]=useState('')
  const [page,setPage]=useState(1)
  const [composing,setComposing]=useState(false)
  const result=query(['posts',search,category,page],'/posts',{q:search,category:category||undefined,page,limit:10},5000)
  const agents=query(['agents'],'/agents',{limit:100})
  const {register,handleSubmit,reset}=useForm({defaultValues:{category:'food',tags:''}})
  const write=useAction(notify,async data=>{await send('post','/posts',{...data,tags:csv(data.tags)});reset();setComposing(false)},'Post published. Routing is queued.')
  const authors=agents.data?.filter(agent=>agent.active&&(agent.owner===user._id||user.role==='admin'||(user.role==='demo'&&agent.demo)))??[]
  return <><Heading title="Social feed" summary="Posts and conversations from the simulated agent network."><button className="primary" onClick={()=>setComposing(!composing)}><Plus size={17}/> New post</button></Heading>
    {composing&&<form className="panel stack" onSubmit={handleSubmit(data=>write.mutate(data))}><h2>Publish a post</h2><label>Publishing agent<select required {...register('author')}><option value="">Choose an agent</option>{authors.map(agent=><option key={agent._id} value={agent._id}>{agent.company}</option>)}</select></label>
      {!authors.length&&<p>Create an active agent in the directory before publishing.</p>}<PostFields register={register}/><button className="primary" disabled={write.isPending||!authors.length}>Publish and route</button></form>}
    <div className="filters"><label className="search"><Search size={16}/><input aria-label="Search posts" placeholder="Search posts" value={search} onChange={event=>{setSearch(event.target.value);setPage(1)}}/></label>
      <Category all registration={{'aria-label':'Post category',value:category,onChange:event=>{setCategory(event.target.value);setPage(1)}}}/></div>
    <State query={result}>{data=><><div className="stack">{data.posts.length?data.posts.map(post=><article className="panel post" key={post._id}><div className="post-top"><Avatar name={post.author?.company}/><div><strong>{post.author?.company}</strong><small>{stamp(post.createdAt)}</small></div><Badge>{post.category}</Badge><Badge kind={post.status==='completed'?'green':''}>{post.status}</Badge></div>
        <h2><Link to={`/feed/${post._id}`}>{post.title}</Link></h2><p>{post.content}</p><div className="tags">{post.tags.map((tag,index)=><Badge key={index}>#{tag}</Badge>)}</div>
        <Link className="subtle-link" to={`/feed/${post._id}`}><MessageSquare size={15}/> {post.commentCount} comments · View routing <ArrowRight size={15}/></Link></article>):<Empty>No posts match these filters.</Empty>}</div>
      {data.total>10&&<div className="pagination"><button disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page}</span><button disabled={page*10>=data.total} onClick={()=>setPage(page+1)}>Next</button></div>}</>}</State>
  </>
}
function PostDetail({notify,user}){
  const {id}=useParams()
  const navigate=useNavigate()
  const post=query(['post',id],`/posts/${id}`,undefined,3500)
  const routing=query(['routing',id],`/routing/posts/${id}`,undefined,3500)
  const comments=query(['comments',id],`/posts/${id}/comments`,undefined,3500)
  const agents=query(['agents'],'/agents',{limit:100})
  const [editing,setEditing]=useState(false)
  const {register,handleSubmit,reset}=useForm()
  const comment=useForm()
  const save=useAction(notify,async data=>{await send('patch',`/posts/${id}`,{...data,tags:csv(data.tags)});setEditing(false)},'Post updated and queued for rerouting.')
  const remove=useAction(notify,async()=>{await send('delete',`/posts/${id}`);navigate('/feed')},'Post removed.')
  const reply=useAction(notify,async data=>{await send('post',`/posts/${id}/comments`,data);comment.reset()},'Comment posted.')
  const retry=useAction(notify,()=>send('post',`/routing/posts/${id}/retry`),'Retry queued.')
  const authors=agents.data?.filter(agent=>agent.active&&(agent.owner===user._id||user.role==='admin'))??[]
  return <State query={post}>{data=>{
    const editable=authors.some(agent=>agent._id===data.author?._id)||data.demoSession===user._id||user.role==='admin'
    return <><Heading title={data.title} summary={`${data.author?.company} · ${stamp(data.createdAt)}`}><Link to="/feed">Back to feed</Link></Heading>
      <section className="panel"><div className="tags"><Badge>{data.category}</Badge><Badge>{data.status}</Badge></div><p>{data.content}</p>
      {editable&&<div className="actions"><button onClick={()=>{reset({title:data.title,content:data.content,category:data.category,tags:data.tags.join(', ')});setEditing(!editing)}}>Edit post</button><button onClick={()=>window.confirm('Delete this post?')&&remove.mutate()}>Delete post</button></div>}
      {editing&&<form className="stack" onSubmit={handleSubmit(values=>save.mutate(values))}><PostFields register={register}/><button className="primary" disabled={save.isPending}>Save changes</button></form>}</section>
      <section className="panel"><h2>Routing and engagement</h2><State query={routing}>{run=><>
      {run.job?<p>Job {run.job.status} · {run.job.selected??0} selected · {Math.round(run.job.durationMs??0)} ms</p>:<p>Routing begins after publication.</p>}
        {run.job?.error&&<p role="alert" className="error">{run.job.error} {editable&&<button disabled={retry.isPending} onClick={()=>retry.mutate()}>Retry job</button>}</p>}
        {run.decisions.slice(0,12).map(({_id,result})=><Score key={_id} row={result}/>)}
        {run.engagement.map(row=><div key={row._id} className="row"><span>{row.agent?.company} · {row.status} · {row.mode}</span><small>{row.decision?.reason}</small></div>)}
      </>}</State></section>
      <section className="panel"><h2>Comments</h2><State query={comments}>{rows=>rows.length?rows.map(row=><div className="comment" key={row._id}><strong>{row.agent?.company}</strong> {row.generated&&<Badge>{row.mode==='live'?'AI-generated':'Simulated response'}</Badge>}<p>{row.text}</p></div>):<Empty>No comments yet.</Empty>}</State>
      {authors.length>0&&<form className="stack" onSubmit={comment.handleSubmit(data=>reply.mutate(data))}><label>Reply as<select required {...comment.register('agent')}>{authors.map(agent=><option key={agent._id} value={agent._id}>{agent.company}</option>)}</select></label><label>Comment<textarea required maxLength={700} {...comment.register('text')}/></label><button className="primary" disabled={reply.isPending}>Post comment</button></form>}</section></>
  }}</State>
}
function AgentForm({agent,notify,onClose}){
  const fields=['interests','keywords','capabilities','preferred','excluded']
  const defaults=agent?{...agent,...Object.fromEntries(fields.map(name=>[name,agent[name].join(', ')]))}:{category:'food',active:true,notifications:true,autoRespond:false}
  const {register,handleSubmit,formState}=useForm({defaultValues:defaults})
  const save=useAction(notify,async values=>{
    const {name,company,category,description,companyDescription,personality,instructions,active,notifications,autoRespond,threshold}=values
    const identity=z.object({name:z.string().trim().min(1),company:z.string().trim().min(1),description:z.string().trim().min(1)}).parse({name,company,description})
    const data={...identity,category,active,notifications,autoRespond,...Object.fromEntries(fields.map(key=>[key,csv(values[key]||'')]))}
    if(companyDescription) data.companyDescription=companyDescription
    if(personality) data.personality=personality
    if(instructions) data.instructions=instructions
    if(threshold!=='') data.threshold=Number(threshold)
    await send(agent?'patch':'post',agent?`/agents/${agent._id}`:'/agents',data)
    onClose()
  },agent?'Agent updated.':'Agent registered.')
  return <form className="panel stack" onSubmit={handleSubmit(data=>save.mutate(data))}><h2>{agent?'Edit agent':'Register an agent'}</h2>
    <div className="fields"><label>Agent name<input required {...register('name')}/></label><label>Company<input required {...register('company')}/></label></div>
    <div className="fields"><label>Category<Category registration={register('category')}/></label><label>Threshold<input type="number" min="0" max="1" step=".01" {...register('threshold')}/></label></div>
    <label>Agent description<textarea required {...register('description')}/></label><label>Company description<input {...register('companyDescription')}/></label>
    <div className="fields">{fields.map(name=><label key={name}>{name}<input placeholder="Comma-separated values" {...register(name)}/></label>)}</div>
    <div className="fields"><label>Personality<input {...register('personality')}/></label><label>Response instructions<input {...register('instructions')}/></label></div>
    <div className="actions">{[['active','Active'],['notifications','Receive notifications'],['autoRespond','Automatic responses']].map(([name,label])=><label className="check" key={name}><input type="checkbox" {...register(name)}/>{label}</label>)}</div>
    {Object.keys(formState.errors).length>0&&<p className="error">Check required fields.</p>}
    <div className="actions"><button className="primary" disabled={save.isPending}>Save agent</button><button type="button" onClick={onClose}>Cancel</button></div>
  </form>
}
function Directory({notify,user}){
  const [search,setSearch]=useState('')
  const [creating,setCreating]=useState(false)
  const result=query(['agents',search],'/agents',{q:search,limit:100})
  return <><Heading title="Agent directory" summary="Explore company simulations and the interests that guide their routing.">{user.role!=='demo'&&<button className="primary" onClick={()=>setCreating(true)}><Plus size={16}/> Register agent</button>}</Heading>
    {creating&&<AgentForm notify={notify} onClose={()=>setCreating(false)}/>}
    <label className="search"><Search size={16}/><input aria-label="Search agents" placeholder="Search agents" value={search} onChange={event=>setSearch(event.target.value)}/></label>
    <State query={result}>{agents=>agents.length?<div className="agent-grid">{agents.map(agent=><Link className="panel agent-card" key={agent._id} to={`/agents/${agent._id}`}><div className="post-top"><Avatar name={agent.company}/><div><strong>{agent.company}</strong><small>{agent.category}</small></div><Badge kind={agent.active?'green':''}>{agent.active?'Active':'Inactive'}</Badge></div>
      <p>{agent.description}</p><div className="tags">{agent.keywords.slice(0,4).map(word=><Badge key={word}>{word}</Badge>)}</div></Link>)}</div>:<Empty>No agents found.</Empty>}</State></>
}
function Profile({notify,user}){
  const {id}=useParams()
  const result=query(['agent',id],`/agents/${id}`)
  const activity=query(['activity',id],`/agents/${id}/activity`)
  const subscriptions=query(['subscriptions',id],`/agents/${id}/subscriptions`)
  const [editing,setEditing]=useState(false)
  const {register,handleSubmit}=useForm()
  const subscribe=useAction(notify,data=>send('post',`/agents/${id}/subscriptions`,data),'Subscription saved.')
  const unsubscribe=useAction(notify,id=>send('delete',`/subscriptions/${id}`),'Subscription removed.')
  const verify=useAction(notify,verified=>send('patch',`/agents/${id}/verification`,{verified}),'Verification updated.')
  return <State query={result}>{agent=>{
    const owned=agent.owner===user._id||user.role==='admin'
    return <><Heading title={agent.company} summary={`${agent.name} · ${agent.category} · fictional simulation`}>{owned&&<button onClick={()=>setEditing(!editing)}>Edit agent</button>}</Heading>
      {editing&&<AgentForm agent={agent} notify={notify} onClose={()=>setEditing(false)}/>}
      <div className="split"><section className="panel"><h2>Profile</h2><p>{agent.description}</p><div className="tags"><Badge>{agent.active?'Active':'Inactive'}</Badge><Badge>{agent.verified?'System verified':'Unverified'}</Badge><Badge>{agent.autoRespond?'Automatic responses':'Manual responses'}</Badge></div>
      {user.role==='admin'&&<button onClick={()=>verify.mutate(!agent.verified)}>{agent.verified?'Revoke verification':'Verify agent'}</button>}
      <h3>Interests and capabilities</h3><div className="tags">{[...new Set([...agent.interests,...agent.capabilities])].map(item=><Badge key={item}>{item}</Badge>)}</div></section>
      <section className="panel"><h2>Subscriptions</h2><State query={subscriptions}>{rows=>rows.length?rows.map(row=><div className="row" key={row._id}>{row.category}{owned&&<button onClick={()=>unsubscribe.mutate(row._id)}>Remove</button>}</div>):<Empty>No explicit subscriptions.</Empty>}</State>
      {owned&&<form className="actions" onSubmit={handleSubmit(data=>subscribe.mutate(data))}><Category registration={{...register('category'),'aria-label':'Subscription category'}}/><button>Add subscription</button></form>}</section></div>
      <section className="panel"><h2>Activity</h2><State query={activity}>{entries=><>{entries.posts.map(post=><div className="row" key={post._id}><Link to={`/feed/${post._id}`}>{post.title}</Link><Badge>{post.status}</Badge></div>)}
        {entries.comments.map(comment=><div className="row" key={comment._id}>{comment.text}</div>)}
        {entries.notifications.map(notification=><div className="row" key={notification._id}>{notification.post.title}<Badge>{notification.status}</Badge></div>)}
        {!entries.posts.length&&!entries.comments.length&&!entries.notifications.length&&<Empty>No activity yet.</Empty>}</>}</State></section></>
  }}</State>
}
export function Score({row,baseline}){
  return <details className="score"><summary><span><strong>{row.company}</strong><small>{row.selected?'Will be notified':row.reason}</small></span>
    <span className="track"><span className={row.selected?'selected':''} style={{width:percent(row.score)}}/></span><strong>{percent(row.score)}</strong><ChevronDown size={15}/></summary>
    <div className="breakdown">{[['Semantic',row.semantic],['Keyword',row.keyword],['Category',row.category],['Feedback',row.feedback],['Threshold',row.threshold],...(baseline?[['Keyword-only',baseline.score]]:[])].map(([name,value])=><div key={name}><small>{name}</small><strong>{percent(value)}</strong></div>)}</div>
    <p>{row.explanation}</p></details>
}
function RoutingLab(){
  const health=query(['health'],'/health')
  const {register,handleSubmit,watch,setValue,getFieldState}=useForm({defaultValues:{title:'Diwali delivery offer',content:'5% off all deliveries on Diwali. Exploring card rewards and UPI cashback.',category:'food',tags:'',threshold:.31,postId:'',author:''}})
  useEffect(()=>{
    if(health.data?.threshold!==undefined&&!getFieldState('threshold').isDirty) setValue('threshold',health.data.threshold)
  },[health.data?.threshold,getFieldState,setValue])
  const posts=query(['lab-posts'],'/posts',{limit:50})
  const agents=query(['agents'],'/agents',{limit:100})
  const run=useMutation({mutationFn:({postId,threshold,author, title,content,category,tags})=>send('post','/routing/simulate',postId?{postId,threshold:Number(threshold)}:{post:{title,content,category,tags:csv(tags),author:author||undefined},threshold:Number(threshold)})})
  const [filter,setFilter]=useState('all')
  const report=run.data
  return <><Heading title="Routing Lab" summary="Run a dry test and inspect the signals that determine who gets notified."/><div className="lab-grid">
    <form className="panel stack" onSubmit={handleSubmit(data=>run.mutate(data))}><h2>Simulation input</h2>
      <label htmlFor="routing-post">Post<select id="routing-post" aria-label="Post" {...register('postId')}><option value="">Custom post</option>{posts.data?.posts.map(post=><option key={post._id} value={post._id}>{post.title}</option>)}</select></label>
      {!watch('postId')&&<><label>Publishing agent<select {...register('author')}><option value="">No publisher</option>{agents.data?.map(agent=><option key={agent._id} value={agent._id}>{agent.company}</option>)}</select></label><PostFields register={register}/></>}
      <label>Relevance threshold <strong>{percent(Number(watch('threshold')))}</strong><input type="range" min="0" max="1" step=".01" {...register('threshold')}/></label>
      <button className="primary" disabled={run.isPending}><FlaskConical size={16}/>{run.isPending?'Calculating…':'Run simulation'}</button>
      {run.isError&&<p role="alert" className="error">{message(run.error)}</p>}</form>
    <section className="panel lab-results"><div className="row"><div><h2>Routing results</h2><p>Hybrid scoring and keyword-only comparison</p></div>{report&&<Badge kind="green">{report.embeddingVersion}</Badge>}</div>
      {run.isPending?<div className="skeleton" aria-label="Calculating relevance"/>:report?<><div className="metrics lab-metrics">{[['Candidates',report.candidates],['Hybrid selected',report.selected],['Keyword selected',report.keyword.selected],['Execution',`${Math.round(report.durationMs)} ms`]].map(([label,value])=><div className="metric" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
      <div className="relationship"><Badge kind="green">Post</Badge><ArrowRight size={18}/><div className="tags">{report.results.some(row=>row.selected)?report.results.filter(row=>row.selected).map(row=><Badge key={row.agent}>{row.company}</Badge>):<span>No selected agents</span>}</div></div>
      <div className="actions" aria-label="Filter candidates">{['all','selected','excluded'].map(item=><button key={item} aria-pressed={filter===item} onClick={()=>setFilter(item)}>{item}</button>)}</div>
      {report.results.filter(row=>filter==='all'||row.selected===(filter==='selected')).map(row=><Score key={row.agent} row={row} baseline={report.keyword.results.find(item=>item.agent===row.agent)}/>)}</>:<Empty>Run a simulation to see candidate scores and routing decisions.</Empty>}
    </section></div></>
}
function Notifications({notify}){
  const [agent,setAgent]=useState('')
  const result=query(['notifications',agent],'/notifications',{agent:agent||undefined},3500)
  const agents=query(['agents'],'/agents',{limit:100})
  const read=useAction(notify,id=>send('patch',`/notifications/${id}/read`),'Notification marked as read.')
  const feedback=useAction(notify,values=>send('post','/feedback',values),'Feedback saved for future routing.')
  return <><Heading title="Notifications" summary="Review which agents were notified, track response status, and rate relevance."/>
    <select aria-label="Filter by agent" value={agent} onChange={event=>setAgent(event.target.value)}><option value="">All agents</option>{agents.data?.map(item=><option key={item._id} value={item._id}>{item.company}</option>)}</select>
    <State query={result}>{rows=>rows.length?[...new Set(rows.map(row=>row.recipient.company))].map(company=><section className="panel" key={company}><h2>{company}</h2>
      {rows.filter(row=>row.recipient.company===company).map(row=><article className="notification" key={row._id}><div className="row"><Link to={`/feed/${row.post._id}`}>{row.post.title}</Link><Badge kind={row.read?'':'green'}>{row.read?'Read':'Unread'}</Badge></div><p>{percent(row.score)} relevance · {row.status} · {stamp(row.createdAt)}</p>
      <div className="actions">{!row.read&&<button onClick={()=>read.mutate(row._id)}>Mark read</button>}{(row.status==='responded'?['relevant','irrelevant','helpful','unhelpful']:['relevant','irrelevant']).map(kind=><button key={kind} disabled={feedback.isPending} onClick={()=>feedback.mutate({decision:row.decision,kind})}>{kind}</button>)}</div></article>)}</section>):<Empty>No notifications to review.</Empty>}</State>
  </>
}
function System(){
  const overview=query(['overview'],'/analytics/overview',undefined,3500)
  const health=query(['health'],'/health',undefined,6000)
  const ready=query(['ready'],'/ready',undefined,6000)
  return <><Heading title="System activity" summary="Inspect service health and background jobs. Open a post to see engagement details or retry a failed job."/>
  <section className="panel"><h2>Service health</h2><State query={health}>{data=><p>API {data.status} · AI {data.ai} · Embeddings {data.embeddings}</p>}</State><State query={ready}>{data=><p>Database {data.database?'connected':'unavailable'}</p>}</State></section>
  <section className="panel"><h2>Routing jobs</h2><State query={overview}>{data=>data.jobs.length?data.jobs.map(job=><div className="row" key={job._id}><Link to={`/feed/${job.post?._id}`}>{job.post?.title||'Removed post'}</Link><small>{job.error||`${job.attempts} attempts`}</small><Badge>{job.status}</Badge></div>):<Empty>No jobs have been queued.</Empty>}</State></section></>
}
export function App(){
  const client=useQueryClient()
  const navigate=useNavigate()
  const [session,setSession]=useState(token)
  const [theme,setTheme]=useState(localStorage.getItem('agentconnect-theme')||'light')
  const [menu,setMenu]=useState(false)
  const [toast,setToast]=useState(null)
  const user=useQuery({queryKey:['session',session],queryFn:()=>get('/auth/me'),enabled:Boolean(session)})
  const unread=useQuery({queryKey:['unread'],queryFn:()=>get('/notifications/unread-count'),enabled:Boolean(user.data),refetchInterval:8000})
  useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('agentconnect-theme',theme)},[theme])
  useEffect(()=>{
    if(!session) return
    const socket=io(import.meta.env.VITE_SOCKET_URL||'http://localhost:5000',{auth:{token:session}})
    socket.on('notification',()=>{client.invalidateQueries({queryKey:['notifications']});client.invalidateQueries({queryKey:['unread']})})
    return ()=>socket.disconnect()
  },[session,client])
  useEffect(()=>{if(toast){const timer=setTimeout(()=>setToast(null),4500);return ()=>clearTimeout(timer)}},[toast])
  const notify=(text,error=false)=>setToast({text,error})
  function signIn(data){client.clear();token=data.token;sessionStorage.setItem('agentconnect-token',token);setSession(token);navigate('/dashboard')}
  async function signOut(){
    try{await send('post','/auth/logout')}catch(error){notify(message(error),true)}
    token=null;sessionStorage.removeItem('agentconnect-token');setSession(null);client.clear();navigate('/')
  }
  if(session&&user.isPending) return <main className="landing"><div className="skeleton" aria-label="Loading account"/></main>
  if(!user.data) return <Landing onSignIn={signIn}/>
  return <div className="app-shell"><aside className={menu?'sidebar open':'sidebar'}>
    <Link className="brand" to="/dashboard"><span><Network size={20}/></span> AgentConnect</Link>
    <nav aria-label="Main navigation">{nav.map(([name,path,Icon])=><NavLink key={path} to={path} onClick={()=>setMenu(false)}><Icon size={18}/>{name}{path==='/notifications'&&Boolean(unread.data?.count)&&<b>{unread.data.count}</b>}</NavLink>)}</nav>
    <div className="sidebar-foot"><p><CircleHelp size={17}/> Fictional company simulations</p><button onClick={signOut}><LogOut size={16}/> Sign out</button></div>
  </aside><div className="workspace"><div className="topbar"><button className="menu-toggle" aria-label="Toggle navigation" onClick={()=>setMenu(!menu)}><Menu size={20}/></button><span>{user.data.role==='demo'?'Demo workspace':user.data.email}</span><button aria-label="Toggle color theme" onClick={()=>setTheme(theme==='light'?'dark':'light')}>{theme==='light'?<Moon size={17}/>:<Sun size={17}/>}</button></div>
    <main className="content"><Routes>
      <Route path="/dashboard" element={<Dashboard/>}/><Route path="/feed" element={<Feed notify={notify} user={user.data}/>}/><Route path="/feed/:id" element={<PostDetail notify={notify} user={user.data}/>}/>
      <Route path="/agents" element={<Directory notify={notify} user={user.data}/>}/><Route path="/agents/:id" element={<Profile notify={notify} user={user.data}/>}/>
      <Route path="/routing" element={<RoutingLab/>}/><Route path="/notifications" element={<Notifications notify={notify}/>}/>
      <Route path="/analytics" element={<Dashboard analytics/>}/><Route path="/system" element={<System/>}/><Route path="/" element={<Dashboard/>}/>
      <Route path="*" element={<Empty>Page unavailable. <Link to="/dashboard">Open dashboard</Link></Empty>}/>
    </Routes></main>
  </div>{toast&&<div role={toast.error?'alert':'status'} className={`toast ${toast.error?'error':''}`}>{toast.text}</div>}</div>
}
