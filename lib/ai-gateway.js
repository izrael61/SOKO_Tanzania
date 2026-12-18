'use strict';

const PREFERRED_TEXT_MODELS = ['gpt-5-mini','gemini-3-flash','claude-haiku-4-5'];

function safeRecoveryUrl(value) {
  try {
    const url=new URL(String(value || ''));
    return url.protocol==='https:' && url.hostname==='console.neon.tech' ? url.toString().slice(0,500) : '';
  } catch { return ''; }
}

function cleanGatewayError(payload) {
  const value = payload && (payload.error || payload);
  if (!value || typeof value !== 'object') return {code:'unknown',message:''};
  return {
    code:String(value.code || value.error_code || value.type || '').slice(0,100),
    message:String(value.message || value.detail || '').slice(0,500),
    unavailableReason:String(value.unavailable_reason || '').slice(0,100),
    recoveryUrl:safeRecoveryUrl(value.recovery_url)
  };
}

async function resolveGatewayChatModel(baseUrl, token) {
  let response;
  try {
    let gatewayHost=String(baseUrl);
    while (gatewayHost.endsWith('/')) gatewayHost=gatewayHost.slice(0,-1);
    response = await fetch(gatewayHost + '/v1/models', {
      method:'GET',
      headers:{Authorization:'Bearer '+token,'Accept':'application/json'},
      signal:AbortSignal.timeout(12000)
    });
  } catch (error) {
    return {ok:false,status:503,code:'gateway_unreachable',message:'Imeshindikana kuwasiliana na Neon AI Gateway. Angalia muunganisho na ujaribu tena.'};
  }
  const payload=await response.json().catch(()=>null);
  if (!response.ok) {
    const upstream=cleanGatewayError(payload);
    const noModelAccess=upstream.code==='not_enabled'||upstream.unavailableReason==='paid_plan_required';
    return {ok:false,status:response.status,code:upstream.code||'model_catalog_unavailable',
      message:noModelAccess
        ? 'Neon AI Gateway haina modeli iliyoruhusiwa kwa sasa. Hakiki prepaid AI Gateway credits na model access kwenye Neon Console.'
        : (upstream.message||'Neon AI Gateway imeshindwa kuonyesha orodha ya models.'),
      unavailableReason:upstream.unavailableReason,recoveryUrl:upstream.recoveryUrl};
  }
  const models=Array.isArray(payload?.data)?payload.data:[];
  const enabled=models.filter(model=>model && model.enabled===true);
  const textModels=enabled.filter(model=>{
    const input=Array.isArray(model.architecture?.input_modalities)?model.architecture.input_modalities:[];
    const output=Array.isArray(model.architecture?.output_modalities)?model.architecture.output_modalities:[];
    return (!input.length || input.includes('text')) && (!output.length || output.includes('text'));
  });
  const candidates=textModels.length?textModels:enabled;
  if (!candidates.length) {
    const sample=models.find(model=>model && model.unavailable_reason);
    const reason=sample?.unavailable_reason || 'no_enabled_models';
    const recoveryUrl=safeRecoveryUrl(sample?.recovery_url);
    const message=reason==='paid_plan_required'
      ? 'SOKO AI haijaruhusiwa kutumia modeli kwa sababu akaunti ya Neon haina AI Gateway prepaid credits. Ongeza credits kwenye Neon Console → Billing, kisha ujaribu tena.'
      : 'Neon AI Gateway haijawezesha modeli yoyote kwa sasa. Angalia model access kwenye ukurasa wa AI Gateway wa branch yako ya production.';
    return {ok:false,status:503,code:reason,message,recoveryUrl,modelCount:models.length};
  }
  let selected=PREFERRED_TEXT_MODELS.map(id=>candidates.find(model=>model.id===id)).find(Boolean);
  if (!selected) selected=candidates.find(model=>/mini|flash|haiku|small/i.test(String(model.id||'')));
  if (!selected) selected=candidates[0];
  return {ok:true,model:String(selected.id),availableModels:candidates.length,modelCount:models.length};
}

function formatGatewayCompletionFailure(status, payload) {
  const upstream=cleanGatewayError(payload);
  const code=upstream.code || 'upstream_error';
  const recoveryUrl=upstream.recoveryUrl;
  if (status===403 || code==='not_enabled' || upstream.unavailableReason==='paid_plan_required') {
    return {
      status:503,code,
      error:'SOKO AI imefika Neon AI Gateway, lakini Neon haijawezesha model kwa akaunti hii. Kagua prepaid AI Gateway credits na ruhusa ya model kwenye Neon Console.',
      recoveryUrl
    };
  }
  if (status===429) return {
    status:429,code,
    error:'SOKO AI imefikia kikomo cha matumizi kwa muda. Subiri kidogo kisha ujaribu tena.',
    recoveryUrl
  };
  return {
    status:502,code,
    error:'Neon AI Gateway imekataa ombi la SOKO AI. Model: '+(upstream.message||'haipatikani kwa sasa.'),
    recoveryUrl
  };
}

module.exports = {resolveGatewayChatModel,formatGatewayCompletionFailure};