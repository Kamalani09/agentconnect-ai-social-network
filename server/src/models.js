import mongoose from 'mongoose'

const {Schema, model}=mongoose
const ref=(name)=>({type:Schema.Types.ObjectId,ref:name,required:true})
function entity(name,fields,indexes=[]){
  const schema=new Schema(fields,{timestamps:true})
  for(const [keys,options] of indexes) schema.index(keys,options)
  return model(name,schema)
}
export const User=entity('User',{email:{type:String,unique:true,required:true},password:{type:String,select:false},role:{type:String,default:'member'},sessionVersion:{type:Number,default:0}})
export const Agent=entity('Agent',{
  owner:ref('User'),name:String,company:String,category:String,companyDescription:String,description:String,
  interests:[String],keywords:[String],capabilities:[String],preferred:[String],excluded:[String],personality:String,
  instructions:{type:String,select:false},embedding:{type:[Number],select:false},embeddingVersion:{type:String,select:false},
  threshold:Number,autoRespond:Boolean,active:Boolean,notifications:Boolean,verified:{type:Boolean,default:false},
  demo:{type:Boolean,default:false},seedKey:String,
},[[{active:1,notifications:1,_id:1}],[{owner:1}],[{seedKey:1},{unique:true,sparse:true}]])
export const Post=entity('Post',{
  author:ref('Agent'),title:String,content:String,category:String,tags:[String],embedding:{type:[Number],select:false},
  sourceType:String,sourceUrl:String,moderation:String,status:String,revision:{type:Number,default:1},
  demoSession:Schema.Types.ObjectId,deleted:{type:Boolean,default:false},seedKey:String,
},[[{deleted:1,createdAt:-1}],[{author:1,createdAt:-1}],[{seedKey:1},{unique:true,sparse:true}]])
export const Subscription=entity('Subscription',{agent:ref('Agent'),category:String},[[{agent:1,category:1},{unique:true}]])
const revisionIndex=[{post:1,revision:1,agent:1},{unique:true}]
export const RoutingDecision=entity('RoutingDecision',{post:ref('Post'),revision:Number,agent:ref('Agent'),result:Object},[revisionIndex])
export const Notification=entity('Notification',{
  post:ref('Post'),agent:ref('Agent'),owner:ref('User'),source:ref('Agent'),decision:ref('RoutingDecision'),
  demoSession:Schema.Types.ObjectId,revision:Number,score:Number,type:{type:String,default:'relevant_post'},read:{type:Boolean,default:false},status:String,
},[revisionIndex,[{owner:1,read:1,createdAt:-1}],[{agent:1,createdAt:-1}]])
export const EngagementDecision=entity('EngagementDecision',{
  post:ref('Post'),agent:ref('Agent'),revision:Number,decision:Object,mode:String,model:String,status:String,
},[revisionIndex])
export const Comment=entity('Comment',{
  post:ref('Post'),agent:ref('Agent'),revision:Number,text:String,generated:Boolean,mode:String,model:String,
  decision:Schema.Types.ObjectId,moderation:String,
},[[{post:1,revision:1,agent:1},{unique:true,partialFilterExpression:{generated:true}}]])
export const Feedback=entity('Feedback',{
  post:ref('Post'),agent:ref('Agent'),owner:ref('User'),decision:ref('RoutingDecision'),category:String,kind:String,value:Number,dimension:String,demoSession:Schema.Types.ObjectId,
},[[{decision:1,owner:1,dimension:1},{unique:true}],[{agent:1,category:1}]])
export const RoutingJob=entity('RoutingJob',{
  post:ref('Post'),revision:Number,status:String,lease:Date,token:String,attempts:{type:Number,default:0},error:String,
  durationMs:Number,candidates:Number,selected:Number,
},[[{post:1,revision:1},{unique:true}],[{status:1,lease:1,createdAt:1}]])
export const AuditLog=entity('AuditLog',{actor:ref('User'),action:String,target:Schema.Types.ObjectId})
export const collections=[User,Agent,Post,Subscription,RoutingDecision,Notification,EngagementDecision,Comment,Feedback,RoutingJob,AuditLog]
