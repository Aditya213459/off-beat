import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { io } from 'socket.io-client';
const server = spawn(process.execPath,['--import','tsx','server/index.ts'],{
 env:{...process.env,PORT:'3228',HOST:'127.0.0.1'},stdio:['ignore','pipe','inherit']
});
const clients=[];
const base='http://127.0.0.1:3228';
async function open(transport='polling') {
 const s=io(base,{transports:[transport],forceNew:true,reconnection:false});
 clients.push(s);
 s.on('room:state',v=>{s.view=v});
 await once(s,'connect',{signal:AbortSignal.timeout(4000)});
 return s;
}
const send=(s,event,data={})=>s.timeout(2500).emitWithAck(event,data);
try {
 await once(server.stdout,'data',{signal:AbortSignal.timeout(10000)});
 assert.equal((await (await fetch(base+'/api/health')).json()).ok,true);
 const host=await open('websocket'), a=await open(), b=await open();
 const privateRoom=await send(host,'createRoom',{name:'Host'});
 const first=await send(a,'quickMatch',{name:'One'});
 assert(first.ok && first.code!==privateRoom.code);
 const second=await send(b,'quickMatch',{name:'Two'});
 assert(second.ok && second.matched && second.code===first.code);
 assert((await send(a,'setReady',{ready:true})).ok);
 assert(a.view.players.find(p=>p.id===first.playerId).ready);
 console.log('PASS Quick Match, private isolation, Ready, polling and WebSocket');
 await send(host,'updateSettings',{settings:{password:'example'}});
 await send(host,'updateSettings',{settings:{rounds:3}});
 const guest=await open();
 assert.equal((await send(guest,'joinRoom',{code:privateRoom.code})).ok,false);
 assert((await send(guest,'joinRoom',{code:privateRoom.code,password:'example'})).ok);
 assert.equal(host.view.players.length,2);
 a.disconnect();
 const resumed=await open();
 assert((await send(resumed,'resume',first)).ok);
 assert.equal(resumed.view.youId,first.playerId);
 assert.equal(resumed.view.hostId,second.playerId);
 assert.equal(resumed.view.players.length,2);
 console.log('PASS password, session recovery and host migration');
 for(const settings of [{daily:true},{botsEnabled:true,practiceBots:3}]){
  const s=await open();
  assert((await send(s,'createRoom',{settings})).ok);
  assert((await send(s,'setReady',{ready:true})).ok);
  assert((await send(s,'startMatch')).ok);
  assert.equal(s.view.status,'playing');
 }
 console.log('PASS Daily and Solo startup');
} finally {clients.forEach(s=>s.close());server.kill();}
