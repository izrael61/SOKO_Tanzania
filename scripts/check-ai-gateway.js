'use strict';

const assert=require('node:assert/strict');
const {resolveGatewayChatModel,formatGatewayCompletionFailure}=require('../lib/ai-gateway');

async function main(){
  const originalFetch=global.fetch;
  try {
    global.fetch=async()=>({
      ok:true,
      status:200,
      json:async()=>({data:[
        {id:'gpt-5-pro',enabled:false,unavailable_reason:'restricted'},
        {id:'gemini-3-flash',enabled:true,architecture:{input_modalities:['text'],output_modalities:['text']}},
        {id:'gpt-5-mini',enabled:true,architecture:{input_modalities:['text'],output_modalities:['text']}}
      ]})
    });
    const selected=await resolveGatewayChatModel('https://example.neon.tech/','test-token');
    assert.equal(selected.ok,true);
    assert.equal(selected.model,'gpt-5-mini');
    assert.equal(selected.availableModels,2);

    global.fetch=async()=>({
      ok:true,
      status:200,
      json:async()=>({data:[
        {id:'gpt-5-mini',enabled:false,unavailable_reason:'paid_plan_required',recovery_url:'https://console.neon.tech/app/orgs/test/billing'}
      ]})
    });
    const blocked=await resolveGatewayChatModel('https://example.neon.tech','test-token');
    assert.equal(blocked.ok,false);
    assert.equal(blocked.code,'paid_plan_required');
    assert.match(blocked.message,/prepaid credits/i);
    assert.equal(blocked.recoveryUrl,'https://console.neon.tech/app/orgs/test/billing');

    const denied=formatGatewayCompletionFailure(403,{error:{code:'not_enabled',message:'not enabled'}});
    assert.equal(denied.status,503);
    assert.equal(denied.code,'not_enabled');

    const limited=formatGatewayCompletionFailure(429,{error:{code:'rate_limited'}});
    assert.equal(limited.status,429);
    process.stdout.write('AI Gateway model discovery tests passed.\\n');
  } finally {
    global.fetch=originalFetch;
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
