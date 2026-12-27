'use strict';
const assert=require('assert');
const Storage=require('../js/storage');
const data=new Map([['xy-history-v1',[]],['xy-progression-v1',{version:1}],['xy-telemetry-v1',{version:1}],['xy-best-v1:classic:',5],['other-key','keep']]);
const wx={getStorageSync:k=>data.get(k),setStorageSync:(k,v)=>data.set(k,v),getStorageInfoSync:()=>({keys:[...data.keys()]}),removeStorageSync:k=>data.delete(k)};
const s=new Storage(wx);assert(s.clear());assert(!data.has('xy-history-v1'));assert(!data.has('xy-progression-v1'));assert(!data.has('xy-telemetry-v1'));assert(!data.has('xy-best-v1:classic:'));assert(data.has('other-key'));
console.log('Delete-data PASS: history, best, progression and local telemetry cleared without touching unrelated storage.');
