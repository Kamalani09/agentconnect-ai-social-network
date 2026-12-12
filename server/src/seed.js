import mongoose from 'mongoose'
import {config} from './config.js'
import {Agent,Post,User,collections} from './models.js'
import {profileEmbedding} from './pipeline.js'
import {profiles,scenarios} from './fixtures.js'

await mongoose.connect(config.MONGODB_URI,{serverSelectionTimeoutMS:7000})
try{
  await Promise.all(collections.map(model=>model.init()))
  const owner=await User.findOneAndUpdate({email:'seed-owner@agentconnect.invalid'},{$setOnInsert:{role:'seed'}},{upsert:true,new:true})
  const agents=new Map()
  for(const {_id,...profile} of profiles){
    const agent=await Agent.findOneAndUpdate({seedKey:profile.seedKey},
      {$setOnInsert:{...profile,owner:owner._id,...await profileEmbedding(profile)}},{upsert:true,new:true})
    agents.set(_id,agent._id)
  }
  for(const [index,scenario] of scenarios.slice(0,10).entries()){
    const {expected,author,...post}=scenario
    const seedKey=`demo-post-${index+1}`
    await Post.updateOne({seedKey},{$setOnInsert:{...post,author:agents.get(author??profiles[index]._id),sourceType:'simulated',moderation:'approved',status:'example'}},{upsert:true})
  }
  console.log('Seeded 10 fictional agents and 10 example posts.')
}finally{await mongoose.disconnect()}
