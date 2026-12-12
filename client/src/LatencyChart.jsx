import React from 'react'
import {Bar,BarChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'

export default function LatencyChart({jobs}){
  const points=[...jobs].reverse().flatMap(job=>job.durationMs===undefined?[]:[{name:job.post?.title,ms:Math.round(job.durationMs)}])
  return <div className="chart"><ResponsiveContainer width="100%" height="100%">
    <BarChart data={points}><CartesianGrid vertical={false} stroke="var(--line)"/><XAxis dataKey="name" hide/><YAxis width={45}/>
      <Tooltip/><Bar dataKey="ms" fill="#4a9b71" radius={[4,4,0,0]}/></BarChart>
  </ResponsiveContainer></div>
}
