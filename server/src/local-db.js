import {MongoMemoryServer} from 'mongodb-memory-server'
import {mkdir} from 'node:fs/promises'
import {resolve} from 'node:path'

const dbPath=resolve('.cache/mongodb-data')
await mkdir(dbPath,{recursive:true})
const mongo=await MongoMemoryServer.create({
  binary:{downloadDir:resolve('.cache/mongodb-bin')},
  instance:{dbPath,port:27017,ip:'127.0.0.1',storageEngine:'wiredTiger'},
})
console.log('Local MongoDB is ready at mongodb://127.0.0.1:27017/agentconnect')
process.on('SIGINT',()=>mongo.stop({doCleanup:false}))
process.on('SIGTERM',()=>mongo.stop({doCleanup:false}))
