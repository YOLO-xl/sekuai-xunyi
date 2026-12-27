const Storage=require('./storage');
class Board{
 constructor(wx,config){this.wx=wx;this.config=config;this.storage=new Storage(wx);this.enabled=!!config.cloudEnvId;this.error='';if(this.enabled){try{if(!wx.cloud)throw Error();wx.cloud.init({env:config.cloudEnvId,traceUser:false})}catch(_){this.error='当前环境不支持云开发，请检查正式账号与环境'}}}
 async call(action,data={}){if(!this.enabled)throw Error('未配置共享榜，当前为本机历史');if(this.error)throw Error(this.error);let r,timer;try{r=await Promise.race([this.wx.cloud.callFunction({name:this.config.cloudFunctionName||'colorService',data:{...data,action}}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error()),3000)})])}catch(_){throw Error('云服务未连接，请检查网络和部署后重试')}finally{clearTimeout(timer)}if(!r.result||!r.result.ok)throw Error(r.result&&r.result.error||'云服务返回异常');return r.result.data}
 history(){return this.storage.history()}
 save(e,startedAt,endedAt=Date.now()){return this.storage.saveRound(e,startedAt||endedAt,endedAt)}
 local(mode,date,page){
  const scoreOf=r=>r&&r.schemaVersion===2&&r.result?r.result.score:r.score;
  // Old-scale scores are not comparable with the current scoring, so the
  // local board only ranks current-scale (scoreVersion 2) records.
  const eligible=r=>r&&((r.extra&&r.extra.scoreVersion>=2)||r.scoreVersion>=2)&&(r.schemaVersion===2?r.status&&r.status.rankable&&!r.status.assisted:r.rankable!==false&&!r.assisted);
  const timeOf=r=>r&&Number.isFinite(r.endedAt)?r.endedAt:r.time||0;
  const rows=this.history().filter(r=>r.mode===mode&&(mode!=='daily'||r.date===date)&&eligible(r))
   .sort((a,b)=>scoreOf(b)-scoreOf(a)||timeOf(a)-timeOf(b)).slice(0,20);
  const title=(this.storage.progression.snapshot().currentTitle||{}).name||'';
  return{rows:rows.slice(page*5,page*5+5).map((r,i)=>({nickname:'本机挑战记录',title,score:scoreOf(r),rank:page*5+i+1})),mine:rows.length?{score:scoreOf(rows[0]),rank:null}:null,total:rows.length,page,hasNext:(page+1)*5<rows.length}
 }
}
module.exports=Board;
