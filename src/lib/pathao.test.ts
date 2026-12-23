import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PATHAO_PIPELINE_STEPS,
  PATHAO_PRODUCTION_BASE_URL,
  PATHAO_SANDBOX_BASE_URL,
  buildPathaoOrderPayload,
  buildPathaoPricePayload,
  buildPathaoStorePayload,
  calculatePathaoCollectAmount,
  getPathaoPublicTrackingUrl,
  isValidPathaoConsignmentId,
  mapPathaoStatusToPipeline,
  normalizePathaoPhone,
  resolvePathaoBaseUrl,
  suggestPathaoCityId,
} from './pathao.ts';

test('resolvePathaoBaseUrl allowlists only official Pathao HTTPS hosts', () => {
  assert.deepEqual(resolvePathaoBaseUrl(''), {
    baseUrl: PATHAO_PRODUCTION_BASE_URL,
    mode: 'production',
    valid: true,
  });
  assert.deepEqual(resolvePathaoBaseUrl('sandbox'), {
    baseUrl: PATHAO_SANDBOX_BASE_URL,
    mode: 'sandbox',
    valid: true,
  });
  assert.deepEqual(resolvePathaoBaseUrl('https://courier-api-sandbox.pathao.com/'), {
    baseUrl: PATHAO_SANDBOX_BASE_URL,
    mode: 'sandbox',
    valid: true,
  });
  assert.equal(resolvePathaoBaseUrl('http://127.0.0.1:8080').valid, false);
  assert.equal(resolvePathaoBaseUrl('https://evil.example.com').valid, false);
});

test('normalizePathaoPhone converts +880 / 880 formats to 11-digit BD mobile', () => {
  assert.equal(normalizePathaoPhone('+880 1712-345678'), '01712345678');
  assert.equal(normalizePathaoPhone('8801812345678'), '01812345678');
  assert.equal(normalizePathaoPhone('01912345678'), '01912345678');
});

test('calculatePathaoCollectAmount charges COD and zeroes verified digital payments', () => {
  assert.equal(
    calculatePathaoCollectAmount({ paymentMethod: 'cod', paymentStatus: 'cod_due', total: 2306 }),
    2306,
  );
  assert.equal(
    calculatePathaoCollectAmount({ paymentMethod: 'bkash', paymentStatus: 'verified', total: 2301 }),
    0,
  );
  assert.equal(
    calculatePathaoCollectAmount({ paymentMethod: 'nagad', paymentStatus: 'pending', total: 2301 }),
    2301,
  );
});

test('suggestPathaoCityId resolves district spelling aliases cleanly', () => {
  const cities = [
    { city_id: 1, city_name: 'Dhaka' },
    { city_id: 2, city_name: 'Chittagong' },
    { city_id: 15, city_name: 'Comilla' },
  ];
  assert.equal(suggestPathaoCityId('Chattogram', cities), 2);
  assert.equal(suggestPathaoCityId('Cumilla', cities), 15);
  assert.equal(suggestPathaoCityId('Dhaka', cities), 1);
});

test('buildPathaoOrderPayload validates address length, BD phone, and weight', () => {
  const invalidPhone = buildPathaoOrderPayload({
    storeId: 123,
    merchantOrderId: 'RDR-1001',
    recipientName: 'Tanvir Ahmed',
    recipientPhone: '12345',
    recipientAddress: 'House 12, Road 5, Banani, Dhaka',
    itemQuantity: 1,
    itemWeight: 0.5,
    amountToCollect: 1500,
  });
  assert.equal(invalidPhone.ok, false);

  const valid = buildPathaoOrderPayload({
    storeId: 55876,
    merchantOrderId: 'RDR-104281',
    recipientName: 'Tanvir Ahmed',
    recipientPhone: '+8801712345678',
    recipientAddress: 'House 14, Road 11, Banani, Dhaka',
    recipientCity: 1,
    recipientZone: 10,
    itemQuantity: 2,
    itemWeight: 0.5,
    itemDescription: 'Smartwatch x1',
    amountToCollect: 2306,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.payload.recipient_phone, '01712345678');
    assert.equal(valid.payload.store_id, 55876);
    assert.equal(valid.payload.delivery_type, 48);
    assert.equal(valid.payload.item_type, 2);
    assert.equal(valid.payload.amount_to_collect, 2306);
  }
});

test('isValidPathaoConsignmentId blocks path traversal characters', () => {
  assert.equal(isValidPathaoConsignmentId('DA1234567890'), true);
  assert.equal(isValidPathaoConsignmentId('PT-998812'), true);
  assert.equal(isValidPathaoConsignmentId('../secrets'), false);
  assert.equal(isValidPathaoConsignmentId('abc/def'), false);
  assert.equal(
    getPathaoPublicTrackingUrl(' DA1234567890 '),
    'https://merchant.pathao.com/public-tracking?consignment_id=DA1234567890',
  );
});

test('buildPathaoStorePayload validates store contact, address, and city/zone/area', () => {
  const shortAddr = buildPathaoStorePayload({
    name: 'RODROW Hub',
    contactName: 'Tanvir',
    contactNumber: '01712345678',
    address: 'Short addr',
    cityId: 1,
    zoneId: 10,
    areaId: 101,
  });
  assert.equal(shortAddr.ok, false);

  const valid = buildPathaoStorePayload({
    name: 'RODROW Main Hub',
    contactName: 'Tanvir Ahmed',
    contactNumber: '+8801712345678',
    secondaryContact: '01812345678',
    address: 'House 14, Road 11, Banani, Dhaka 1213',
    cityId: 1,
    zoneId: 10,
    areaId: 101,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.payload.contact_number, '01712345678');
    assert.equal(valid.payload.secondary_contact, '01812345678');
    assert.equal(valid.payload.city_id, 1);
    assert.equal(valid.payload.zone_id, 10);
    assert.equal(valid.payload.area_id, 101);
  }
});

test('buildPathaoPricePayload enforces store, city, zone, and clamps weight', () => {
  const missingZone = buildPathaoPricePayload({
    storeId: 55876,
    recipientCity: 1,
    recipientZone: 0,
    itemWeight: 0.5,
  });
  assert.equal(missingZone.ok, false);

  const valid = buildPathaoPricePayload({
    storeId: 55876,
    recipientCity: 1,
    recipientZone: 12,
    itemWeight: 0.2,
    deliveryType: 12,
    itemType: 2,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.payload.item_weight, 0.5);
    assert.equal(valid.payload.delivery_type, 12);
    assert.equal(valid.payload.item_type, 2);
  }
});

test('mapPathaoStatusToPipeline maps official Pathao slugs across the 7 courier stages', () => {
  assert.equal(PATHAO_PIPELINE_STEPS.length, 7);
  assert.equal(mapPathaoStatusToPipeline('Pickup_Requested', 'Pickup Requested').stageKey, 'pickup_requested');
  assert.equal(mapPathaoStatusToPipeline('Picked', 'Picked').stageKey, 'picked');
  assert.equal(mapPathaoStatusToPipeline('At_the_Sorting_HUB', 'At the Sorting HUB').stageKey, 'sorting_hub');
  assert.equal(mapPathaoStatusToPipeline('In_Transit', 'In Transit').stageKey, 'in_transit');
  assert.equal(
    mapPathaoStatusToPipeline('Received_at_Last_Mile_HUB', 'Received at Last Mile HUB').stageKey,
    'last_mile_hub',
  );
  assert.equal(
    mapPathaoStatusToPipeline('Assigned_for_Delivery', 'Assigned for Delivery').mappedOrderStatus,
    'out_for_delivery',
  );
  assert.equal(mapPathaoStatusToPipeline('Delivered', 'Delivered').mappedOrderStatus, 'delivered');
  assert.equal(mapPathaoStatusToPipeline('Hold', 'Hold').alertKind, 'hold');
  assert.equal(mapPathaoStatusToPipeline('Return', 'Return').alertKind, 'return');
});

