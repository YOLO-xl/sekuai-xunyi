'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Storage=require('../js/storage');
function wxMock(seed={}){const map=new Map(Object.entries(seed));return{map,getStorageSync:k=>map.get(k),setStorageSync:(k,v)=>map.set(k,v),getStorageInfoSync:()=>({keys:[...map.keys()]}),removeStorageSync:k=>map.delete(k)}};
test('migrates V2 history without losing scores and fills missing dates',()=>{
 const wx=wxMock({'xy-history-v1':[{mode:'classic',date:'',score:12,time:Date.UTC(2026,10,7,18)},{mode:'daily',date:'2026-11-08',score:8,time:1}]});
 const storage=new Storage(wx);const rows=storage.history();
 assert.equal(rows.length,2);assert.equal(rows[0].score,12);assert.equal(rows[0].date,'2026-11-08');
 assert.equal(wx.getStorageSync('xy-storage-v1:migrated'),true);assert.deepEqual(storage.syncQueue(),[]);
});
test('stores mode-specific best and complete non-assisted round records',()=>{
 const wx=wxMock();const storage=new Storage(wx);const e={mode:'classic',date:'',score:15,found:12,maxCombo:5,mistakes:2,assisted:false,failed:false,rankable:()=>true};
 const record=storage.saveRound(e,100,200);assert.equal(record.score,15);assert.equal(record.startedAt,100);assert.equal(storage.best('classic'),15);assert.equal(storage.history().length,1);
 storage.saveRound({...e,score:9},300,400);assert.equal(storage.best('classic'),15);assert.equal(storage.history().length,2);
});
test('does not store assisted rounds and clears V2/V3 keys',()=>{
 const wx=wxMock();const storage=new Storage(wx);assert.equal(storage.saveRound({mode:'levels',assisted:true,score:99}),null);
 storage.setBest('levels','',20);storage.enqueue({id:'round-1'});assert.equal(storage.syncQueue().length,1);assert.equal(storage.clear(),true);assert.equal(storage.history().length,0);assert.equal(storage.best('levels'),0);assert.equal(storage.syncQueue().length,0);
});

test('repairs malformed history rows and a non-array history container',()=>{
 const wx=wxMock({'xy-history-v1':[
  {id:'ok',mode:'classic',score:5,time:100},
  {id:'bad-score',mode:'classic',score:'oops',time:200},
  null,
  {id:'bad-mode',mode:'unknown',score:99,time:300}
 ]});
 const storage=new Storage(wx);
 assert.deepEqual(storage.history().map(row=>row.id),['ok']);
 const wx2=wxMock({'xy-history-v1':{broken:true}});const storage2=new Storage(wx2);
 assert.deepEqual(storage2.history(),[]);
 assert.deepEqual(wx2.getStorageSync('xy-history-v1'),[]);
});

test('migration is idempotent and preserves standardized records',()=>{
 const standard={id:'std',schemaVersion:2,mode:'classic',date:'2026-11-08',startedAt:10,endedAt:20,duration:10,
  result:{score:18,found:18,maxCombo:4,mistakes:0},status:{endReason:'timeout',completed:true,failed:false,assisted:false,rankable:true},extra:{continueCount:0}};
 const wx=wxMock({'xy-history-v1':[standard,{id:'old',mode:'classic',score:4,time:5},{id:'old',mode:'classic',score:4,time:5}]});
 const first=new Storage(wx);const before=first.history();new Storage(wx);const after=new Storage(wx).history();
 assert.deepEqual(after.map(row=>row.id),before.map(row=>row.id));
 assert.equal(after.find(row=>row.id==='std').result.score,18);
});

test('history is sorted newest-first, capped, and stable for equal timestamps',()=>{
 const rows=Array.from({length:125},(_,i)=>({id:`r${i}`,mode:'classic',score:i,time:i<2?500:1000+i}));
 const wx=wxMock({'xy-history-v1':rows});const storage=new Storage(wx);const history=storage.history();
 assert.equal(history.length,120);
 assert.equal(history[0].id,'r124');
 assert.equal(history.at(-1).id,'r5');
 const tie=wxMock({'xy-history-v1':[{id:'first',mode:'classic',score:1,time:50},{id:'second',mode:'classic',score:2,time:50}]});
 assert.deepEqual(new Storage(tie).history().map(row=>row.id),['first','second']);
});

test('best score is recalculated from history when best-key persistence fails',()=>{
 const map=new Map();
 const wx={getStorageSync:k=>map.get(k),setStorageSync:(k,v)=>{if(k.startsWith('xy-best-v2:'))throw Error('quota');map.set(k,v);},
  getStorageInfoSync:()=>({keys:[...map.keys()]}),removeStorageSync:k=>map.delete(k)};
 const storage=new Storage(wx);
 const result={id:'recover-best',schemaVersion:2,mode:'classic',date:'2026-11-08',startedAt:10,endedAt:20,duration:10,
  result:{score:33,found:1,maxCombo:1,mistakes:0},status:{endReason:'timeout',completed:true,failed:false,assisted:false,rankable:true},extra:{continueCount:0,scoreVersion:2}};
 assert.ok(storage.saveResult(result));
 assert.equal(storage.best('classic'),33);
});

test('clear reports partial failure and removes all owned keys when successful',()=>{
 const wx=wxMock({'xy-history-v1':[],'xy-storage-v1:migrated':true,'xy-sync-queue-v1':[],'xy-best-v1:classic:':9,'unrelated':'keep'});
 const storage=new Storage(wx);
 assert.equal(storage.clear(),true);
 assert.equal(wx.getStorageSync('unrelated'),'keep');
 assert.equal(storage.history().length,0);
 const failing=wxMock({'xy-history-v1':[]});
 failing.removeStorageSync=()=>{throw Error('remove failed')};
 assert.equal(new Storage(failing).clear(),false);
});

test('records view filters by mode and paginates newest-first including assisted history', () => {
  const wx = wxMock();
  const storage = new Storage(wx);
  const rows = [];
  for (let i = 0; i < 7; i++) {
    rows.push({
      id: `records-${i}`, schemaVersion: 2, mode: i % 2 ? 'levels' : 'classic',
      date: '2026-11-08', startedAt: 1000 + i * 100, endedAt: 1100 + i * 100,
      duration: 100, result: { score: i, found: i + 1, maxCombo: i, mistakes: 0 },
      status: { endReason: 'timeout', completed: true, failed: false, assisted: i === 6, rankable: i !== 6 },
      extra: { continueCount: i === 6 ? 1 : 0 }
    });
  }
  wx.setStorageSync(Storage.KEYS.HISTORY_KEY, rows);
  const first = storage.records('', 0, 4);
  assert.equal(first.total, 7);
  assert.equal(first.rows.length, 4);
  assert.equal(first.rows[0].id, 'records-6');
  assert.equal(first.hasNext, true);
  const second = storage.records('', 1, 4);
  assert.equal(second.rows.length, 3);
  assert.equal(second.hasNext, false);
  const classic = storage.records('classic', 0, 10);
  assert.equal(classic.total, 4);
  assert.ok(classic.rows.every(row => row.mode === 'classic'));
});

test('deleting a history item recalculates personal best from remaining eligible results', () => {
  const wx = wxMock();
  const storage = new Storage(wx);
  const make = (id, score, assisted = false) => ({
    id, schemaVersion: 2, mode: 'classic', date: '2026-11-08', startedAt: 10,
    endedAt: score + 20, duration: 10,
    result: { score, found: 1, maxCombo: 1, mistakes: 0 },
    status: { endReason: 'timeout', completed: true, failed: false, assisted, rankable: !assisted },
    extra: { continueCount: assisted ? 1 : 0, scoreVersion: 2 }
  });
  storage.saveResult(make('low', 12));
  storage.saveResult(make('high', 30));
  storage.saveResult(make('assisted', 99, true));
  assert.equal(storage.best('classic'), 30);
  assert.equal(storage.deleteRecord('high'), true);
  assert.equal(storage.best('classic'), 12);
  assert.equal(storage.history().length, 2);
  assert.equal(storage.deleteRecord('missing'), false);
});

test('deleting an only eligible result resets best to zero while retaining assisted history', () => {
  const wx = wxMock();
  const storage = new Storage(wx);
  const row = {
    id: 'only-best', schemaVersion: 2, mode: 'levels', date: '2026-11-08',
    startedAt: 1, endedAt: 2, duration: 1,
    result: { score: 44, found: 2, maxCombo: 2, mistakes: 0 },
    status: { endReason: 'completed', completed: true, failed: false, assisted: false, rankable: true },
    extra: { continueCount: 0, scoreVersion: 2 }
  };
  storage.saveResult(row);
  assert.equal(storage.best('levels'), 44);
  assert.equal(storage.deleteRecord('only-best'), true);
  assert.equal(storage.best('levels'), 0);
});
