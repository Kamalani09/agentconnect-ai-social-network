import {createServer} from 'node:http'
import mongoose from 'mongoose'
import {Server} from 'socket.io'
import {app,authenticate,log} from './app.js'
import {config} from './config.js'
import {collections} from './models.js'
import {workOnce} from './pipeline.js'

await mongoose.connect(config.MONGODB_URI,{serverSelectionTimeoutMS:7000})
await Promise.all(collections.map(model=>model.init()))
const server=createServer(app)
const io=new Server(server,{cors:{origin:config.CLIENT_URL}})
io.use(async(socket,next)=>{
  try{
    const user=await authenticate(socket.handshake.auth.token)
    socket.data.owner=String(user._id)
    next()
  }catch{next(new Error('Sign-in required'))}
})
io.on('connection',socket=>socket.join(socket.data.owner))
let running=null
const timer=setInterval(()=>{
  if(running) return
  running=workOnce((owner,event,payload)=>{
    if(owner) io.to(owner).emit(event,payload)
  }).catch(error=>log.error({type:error.name,code:error.code},'worker failed')).finally(()=>{running=null})
},1000)
server.listen(config.PORT,()=>log.info({port:config.PORT},'AgentConnect started'))
async function stop(){
  clearInterval(timer)
  const deadline=setTimeout(()=>process.exit(1),10000)
  deadline.unref()
  await Promise.all([new Promise(resolve=>io.close(resolve)),running])
  await mongoose.disconnect()
}
process.once('SIGINT',stop)
process.once('SIGTERM',stop)
