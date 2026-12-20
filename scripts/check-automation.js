'use strict';
const assert = require('node:assert/strict');
const {
  STATUS, transitionError, customerData,
  marketplaceSaleData, marketplaceInvoiceData
} = require('../lib/studio-automation');

assert.equal(transitionError(STATUS.NEW, STATUS.PROCESSING), null);
assert.equal(transitionError(STATUS.PROCESSING, STATUS.SHIPPED), null);
assert.equal(transitionError(STATUS.SHIPPED, STATUS.RECEIVED), null);
assert.match(transitionError(STATUS.NEW, STATUS.SHIPPED), /hatua inayofuata/);
assert.match(transitionError(STATUS.SHIPPED, STATUS.CANCELLED), /haiwezi kughairiwa/);
assert.equal(transitionError(STATUS.NEW, STATUS.CANCELLED, 'buyer'), null);
assert.equal(transitionError(STATUS.SHIPPED, STATUS.RECEIVED, 'buyer'), null);
const branchPick = require('../lib/studio-automation').selectStockBranch;
assert.deepEqual(branchPick({stockByBranch:{general:2,dodoma:8,morogoro:5}},4).branchId,'dodoma');
assert.equal(branchPick({branchId:'morogoro',stockByBranch:{morogoro:5,general:50}},6).ok,false);
assert.equal(branchPick({stockQty:9},4).availableQty,9);
assert.match(transitionError(STATUS.PROCESSING, STATUS.SHIPPED, 'buyer'), /Mnunuzi/);
assert.match(transitionError(STATUS.RECEIVED, STATUS.CANCELLED), /imefungwa/);

const customer = customerData({
  name: 'Mteja wa Awali', ordersCount: 2, totalOrderValueTzs: 50000,
  totalSpentTzs: 20000, sourceChannels: ['manual']
}, {
  name: 'Mteja Mpya', phone: '0712345678', linkedTraderId: 'buyer-1'
}, {
  now: '2026-12-20T09:00:00.000Z',
  channel: 'marketplace',
  order: {id:'ORD-1',totalTzs:15000,status:STATUS.NEW}
});
assert.equal(customer.name, 'Mteja Mpya');
assert.equal(customer.ordersCount, 3);
assert.equal(customer.totalOrderValueTzs, 65000);
assert.equal(customer.totalSpentTzs, 20000);
assert.deepEqual(customer.sourceChannels, ['manual','marketplace']);
assert.equal(customer.linkedTraderId, 'buyer-1');

const order = {
  id:'ORD-2', title:'Mchele 25kg', qty:2, total_tzs:80000,
  buyer_name:'Asha', buyer_phone:'255712345678'
};
const sale = marketplaceSaleData(order, {record_id:'CUS-1'}, {
  synced:true,product:{record_id:'PRD-1',data:{name:'Mchele 25kg',costPriceTzs:25000,unit:'Gunia'}}
});
assert.equal(sale.totalTzs,80000);
assert.equal(sale.paidTzs,0);
assert.equal(sale.paymentStatus,'unpaid');
assert.equal(sale.inventorySyncStatus,'synced');
assert.equal(sale.items[0].productId,'PRD-1');
assert.equal(sale.items[0].unitCostTzs,25000);

const invoice = marketplaceInvoiceData(order,sale);
assert.equal(invoice.totalTzs,80000);
assert.equal(invoice.paidTzs,0);
assert.equal(invoice.status,'unpaid');
assert.equal(invoice.marketplaceOrderId,'ORD-2');

process.stdout.write('Trader Studio automation checks passed.\n');
