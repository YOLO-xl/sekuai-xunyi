'use strict';
const cloud=require('wx-server-sdk');
const {createService}=require('./service');
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV});
const service=createService(cloud.database({throwOnNotFound:false}));
exports.main=async event=>{try{return {ok:true,data:await service(event,cloud.getWXContext())}}catch(err){return{ok:false,error:err.publicMessage||'服务暂不可用，请稍后重试'}}};
