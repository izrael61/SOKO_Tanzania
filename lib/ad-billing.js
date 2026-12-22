'use strict';

const crypto=require('node:crypto');

const PACKAGES=Object.freeze({
  IMAGE_MONTHLY:{amountTzs:5000,imageCount:1,videoCount:0,videoMinutes:0,name:'Usajili wa Picha 1'},
  VIDEO_MONTHLY:{amountTzs:30000,imageCount:0,videoCount:1,videoMinutes:1,name:'Usajili wa Video 1 (Dakika 1)'},
  COMBO_MONTHLY:{amountTzs:35000,imageCount:1,videoCount:1,videoMinutes:1,name:'Usajili wa Picha 1 + Video 1 (Dakika 1)'}
});

function addMonth(value){
  const source=new Date(value);
  if(!Number.isFinite(source.getTime()))throw new RangeError('A valid subscription start date is required.');
  const year=source.getUTCFullYear(),month=source.getUTCMonth()+1,day=source.getUTCDate();
  const lastDay=new Date(Date.UTC(year,month+1,0)).getUTCDate();
  return new Date(Date.UTC(year,month,Math.min(day,lastDay),source.getUTCHours(),source.getUTCMinutes(),source.getUTCSeconds(),source.getUTCMilliseconds())).toISOString();
}
function getSnippePaymentReference(data={}){
  const metadata=data.metadata&&typeof data.metadata==='object'?data.metadata:{};
  const urlMetadata=metadata.url_metadata&&typeof metadata.url_metadata==='object'?metadata.url_metadata:{};
  return String(metadata.soko_payment_ref||urlMetadata.soko_payment_ref||data.external_reference||'').trim();
}
function getSnippeSessionReference(data={}){return String(data.session_reference||'').trim();}
function getSnippeProviderReference(data={}){return String(data.reference||'').trim();}
function getSnippeEventId(event={},raw=''){return String(event.id||crypto.createHash('sha256').update(String(raw)).digest('hex'));}
function getSnippeAmount(data={}){
  const amount=data.amount&&typeof data.amount==='object'?Number(data.amount.value):Number(data.amount);
  const currency=data.amount&&typeof data.amount==='object'?String(data.amount.currency||''):String(data.currency||'');
  return {amount,currency};
}
function isSupportedSnippeEvent(type){return ['payment.completed','payment.failed','payment.voided','payment.expired'].includes(String(type||''));}

module.exports={PACKAGES,addMonth,getSnippePaymentReference,getSnippeSessionReference,getSnippeProviderReference,getSnippeEventId,getSnippeAmount,isSupportedSnippeEvent};
