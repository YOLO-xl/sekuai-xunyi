'use strict';
const KEY='xy-telemetry-v1';
class Telemetry{
 constructor(wx,now=()=>Date.now(),uploader=null){this.wx=wx;this.now=now;this.uploader=uploader;this.pendingUploads=[];}
 read(){try{const x=this.wx.getStorageSync(KEY);return x&&x.version===1?x:{version:1,days:{},events:{}}}catch(_){return{version:1,days:{},events:{}}}}
 track(name,mode=''){
  if(!/^(app_open|game_start|game_complete|game_fail|game_quit|item_use|daily_start|share_click|share_attempt|share_open)$/.test(name))return false;
  const s=this.read(),date=new Date(this.now()+28800000).toISOString().slice(0,10);
  s.days[date]=(s.days[date]||0)+1;s.events[name]=(s.events[name]||0)+1;
  if(mode){const key=`${name}:${mode}`;s.events[key]=(s.events[key]||0)+1;}
  const dates=Object.keys(s.days).sort();while(dates.length>90){delete s.days[dates.shift()]}
  try{this.wx.setStorageSync(KEY,s)}catch(_){return false}
  // Aggregate funnel upload: event name only, no identity/mode payload.
  if(this.uploader&&/^(app_open|game_start|game_complete|game_fail|share_attempt|share_open)$/.test(name)){
   let sent=false;
   try{const r=this.uploader(name);if(r){sent=true;if(r.catch)r.catch(()=>{})}}catch(_){}
   // Privacy gate closed (uploader returned null): queue for later flush
   // so the funnel does not lose pre-agreement events.
   if(!sent&&this.pendingUploads.length<20)this.pendingUploads.push(name);
  }
  return true
 }
 flushUploads(){
  if(!this.uploader||!this.pendingUploads.length)return;
  const queued=this.pendingUploads;this.pendingUploads=[];
  for(const name of queued){
   let sent=false;
   try{const r=this.uploader(name);if(r){sent=true;if(r.catch)r.catch(()=>{})}}catch(_){}
   if(!sent&&this.pendingUploads.length<20)this.pendingUploads.push(name);
  }
 }
 snapshot(){return this.read()}
}
Telemetry.KEY=KEY;module.exports=Telemetry;
