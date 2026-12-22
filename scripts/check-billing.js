'use strict';

const assert=require('node:assert/strict');
const {PACKAGES,addMonth,getSnippePaymentReference,getSnippeSessionReference,getSnippeProviderReference,getSnippeEventId,getSnippeAmount,isSupportedSnippeEvent}=require('../lib/ad-billing');

assert.deepEqual(PACKAGES.IMAGE_MONTHLY,{amountTzs:5000,imageCount:1,videoCount:0,videoMinutes:0,name:'Usajili wa Picha 1'});
assert.deepEqual(PACKAGES.VIDEO_MONTHLY,{amountTzs:30000,imageCount:0,videoCount:1,videoMinutes:1,name:'Usajili wa Video 1 (Dakika 1)'});
assert.deepEqual(PACKAGES.COMBO_MONTHLY,{amountTzs:35000,imageCount:1,videoCount:1,videoMinutes:1,name:'Usajili wa Picha 1 + Video 1 (Dakika 1)'});

assert.equal(addMonth('2026-01-31T10:15:00.000Z'),'2026-02-28T10:15:00.000Z');
assert.equal(addMonth('2024-01-31T10:15:00.000Z'),'2024-02-29T10:15:00.000Z');
assert.equal(addMonth('2026-12-31T10:15:00.000Z'),'2027-01-31T10:15:00.000Z');
assert.equal(getSnippePaymentReference({metadata:{soko_payment_ref:'SOKO-A'}}),'SOKO-A');
assert.equal(getSnippePaymentReference({metadata:{url_metadata:{soko_payment_ref:'SOKO-B'}}}),'SOKO-B');
assert.equal(getSnippePaymentReference({external_reference:'SOKO-C'}),'SOKO-C');
assert.equal(getSnippeSessionReference({session_reference:'sess_1'}),'sess_1');
assert.equal(getSnippeProviderReference({reference:'pay_1'}),'pay_1');
assert.deepEqual(getSnippeAmount({amount:{value:35000,currency:'TZS'}}),{amount:35000,currency:'TZS'});
assert.deepEqual(getSnippeAmount({amount:5000,currency:'TZS'}),{amount:5000,currency:'TZS'});
assert.equal(isSupportedSnippeEvent('payment.completed'),true);
assert.equal(isSupportedSnippeEvent('payout.completed'),false);
assert.equal(getSnippeEventId({id:'evt_1'},'payload'),'evt_1');
assert.equal(getSnippeEventId({},'payload'),getSnippeEventId({},'payload'));
process.stdout.write('Advertising entitlement and Snippe webhook helper tests passed.\n');
