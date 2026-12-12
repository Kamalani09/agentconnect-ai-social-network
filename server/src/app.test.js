import {afterAll,beforeAll,expect,it} from 'vitest'
import mongoose from 'mongoose'
import request from 'supertest'
import {MongoMemoryServer} from 'mongodb-memory-server'
import {app} from './app.js'
import {Agent,Comment,Notification,RoutingJob,collections} from './models.js'
import {profileEmbedding,queue,workOnce} from './pipeline.js'
import {profiles,scenarios} from './fixtures.js'

let mongo
beforeAll(async()=>{
  mongo=await MongoMemoryServer.create()
  await mongoose.connect(mongo.getUri())
  await Promise.all(collections.map(model=>model.init()))
})
afterAll(async()=>{await mongoose.disconnect();await mongo?.stop()})
it('publishes, routes, responds, adjusts feedback and isolates reviewer sessions',async()=>{
  const account={email:'owner@example.net',password:'test-password-456'}
  const registration=await request(app).post('/api/auth/register').send(account).expect(201)
  const login=await request(app).post('/api/auth/login').send(account).expect(200)
  const session=login.body.token
  const authorize=call=>call.set('Authorization',`Bearer ${session}`)
  await request(app).get('/api/posts').expect(401)
  await authorize(request(app).post('/api/agents')).send({name:'Missing fields'}).expect(400)
  const created=await authorize(request(app).post('/api/agents')).send({name:'Custom',company:'Example',category:'cloud',description:'Server hosting'}).expect(201)
  await authorize(request(app).patch(`/api/agents/${created.body._id}`)).send({interests:['cloud compute']}).expect(200)
  await authorize(request(app).patch(`/api/agents/${created.body._id}/verification`)).send({verified:true}).expect(403)
  await Agent.insertMany(await Promise.all(profiles.map(async({_id,...agent})=>({...agent,...await profileEmbedding(agent),owner:registration.body.user._id}))))
  const demo=await request(app).post('/api/auth/demo').expect(201)
  const reviewer=call=>call.set('Authorization',`Bearer ${demo.body.token}`)
  const publisher=await Agent.findOne({company:'Swiggy'})
  const {title,content,category,tags}=scenarios[0]
  const publication=await reviewer(request(app).post('/api/posts')).send({title,content,category,tags,author:publisher.id}).expect(202)
  const post=publication.body._id
  await queue(publication.body)
  expect(await RoutingJob.countDocuments({post})).toBe(1)
  expect(await workOnce()).toBe(true)
  expect(await workOnce()).toBe(false)
  const history=await reviewer(request(app).get(`/api/routing/posts/${post}`)).expect(200)
  expect(history.body.job.status).toBe('completed')
  const relevant=history.body.decisions.filter(row=>row.result.selected).map(row=>row.result.company)
  expect(relevant).toEqual(expect.arrayContaining(['PhonePe','HDFC Bank']))
  expect(relevant).not.toContain('Bajaj Auto')
  expect(await Comment.countDocuments({post,mode:'simulation'})).toBeGreaterThan(0)
  const inbox=await reviewer(request(app).get('/api/notifications')).expect(200)
  const notification=inbox.body.find(item=>item.recipient.company==='PhonePe')
  expect(notification.status).toBe('responded')
  await reviewer(request(app).patch(`/api/notifications/${notification._id}/read`)).expect(200)
  await reviewer(request(app).post('/api/feedback')).send({decision:notification.decision,kind:'irrelevant'}).expect(200)
  const comparison=await reviewer(request(app).post('/api/routing/simulate')).send({postId:post}).expect(200)
  expect(comparison.body.results.find(row=>row.company==='PhonePe').feedback).toBeLessThan(0)
  await authorize(request(app).get(`/api/posts/${post}`)).expect(404)
  expect(await Notification.countDocuments({post})).toBe(inbox.body.length)
  await authorize(request(app).post('/api/auth/logout')).expect(204)
  await authorize(request(app).get('/api/auth/me')).expect(401)
})
