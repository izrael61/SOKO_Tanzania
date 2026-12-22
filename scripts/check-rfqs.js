'use strict';

const assert = require('node:assert/strict');
const {
  parseRfqInput, parseQuoteInput, calculateOrderTotal, validDateOnly, validatePostQuantity
} = require('../lib/marketplace-rfqs');

const regions = new Set(['Dar es Salaam','Dodoma','Mwanza']);
const categories = new Set(['Food & Agribusiness','Construction & Hardware']);
const request = parseRfqInput({
  productName:'Mifuko ya saruji', category:'Construction & Hardware',
  specifications:'Saruji ya matumizi ya ujenzi', quantity:'50', unit:'mfuko',
  destinationRegion:'Dodoma', destinationDistrict:'Dodoma mjini',
  targetPriceTzs:'380000', neededBy:'2026-12-29', validDays:'14'
}, {regions,categories,today:'2026-12-22'});
assert.equal(request.quantity,50);
assert.equal(request.targetPriceTzs,380000);
assert.equal(request.validDays,14);
assert.equal(request.destinationRegion,'Dodoma');
assert.throws(() => parseRfqInput({...request,quantity:'2.5'},{regions,categories,today:'2026-12-22'}), /kiasi kizima/);
assert.throws(() => parseRfqInput({...request,destinationRegion:'Nairobi'},{regions,categories,today:'2026-12-22'}), /mkoa sahihi/);
assert.throws(() => parseRfqInput({...request,neededBy:'2026-12-01'},{regions,categories,today:'2026-12-22'}), /tarehe sahihi/);
assert.equal(validDateOnly('2028-02-29'),true);
assert.equal(validDateOnly('2027-02-29'),false);

const quote = parseQuoteInput({
  postId:'POST-1',unitPriceTzs:'7200',deliveryDays:'3',
  deliveryFeeTzs:'12000',validDays:'7',notes:'Delivery in Dodoma.'
});
assert.equal(quote.unitPriceTzs,7200);
assert.equal(quote.deliveryFeeTzs,12000);
assert.equal(quote.deliveryDays,3);
assert.equal(calculateOrderTotal(7200,50,12000),372000);
assert.throws(() => calculateOrderTotal(Number.MAX_SAFE_INTEGER,2,0), /Jumla ya oda/);
assert.equal(validatePostQuantity({minimum_order_qty:20,quantity_increment:10},50),true);
assert.equal(validatePostQuantity({minimum_order_qty:20,quantity_increment:10},55),false);
assert.equal(validatePostQuantity({minimum_order_qty:60,quantity_increment:10},50),false);

process.stdout.write('Marketplace wholesale RFQ checks passed.\\n');
