'use strict';
// Fail closed: no completion event, no reward; no simulated fallback for real ads.
class Reward{
 constructor(wx,id){this.wx=wx;this.id=id;this.pending=null;this.ad=null}
 show(){if(this.pending)return Promise.resolve(false);if(!this.id)return Promise.resolve(false); // no ad unit: never simulate a reward
 return new Promise(resolve=>{let settled=false;const finish=value=>{if(settled)return;settled=true;this.pending=null;if(this.ad){this.ad.offClose(close);this.ad.offError(error)}resolve(value)};const close=res=>finish(!!res&&res.isEnded===true),error=()=>finish(false);this.pending=finish;
 try{if(!this.ad)this.ad=this.wx.createRewardedVideoAd({adUnitId:this.id,disableFallbackSharePage:true});this.ad.onClose(close);this.ad.onError(error);Promise.resolve(this.ad.load()).then(()=>{if(!settled)return this.ad.show()}).catch(error)}catch(_){error()}
 })}
}
module.exports=Reward;
