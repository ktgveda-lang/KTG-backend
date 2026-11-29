'use strict';
const client = require('./client');
const endpoints = require('./endpoints');

const CATEGORY = { PRE_SHIPMENT: 'PRE_SHIPMENT', IN_TRANSIT: 'IN_TRANSIT', OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY', DELIVERED: 'DELIVERED', EXCEPTION: 'EXCEPTION', RETURNED: 'RETURNED', UNKNOWN: 'UNKNOWN' };

function categoryOf(text) {
  const t = String(text || '').toLowerCase();
  if (!t) return CATEGORY.UNKNOWN;
  if (/return(ed)? to sender|returned to sender|return to sender/.test(t)) return CATEGORY.RETURNED;
  if (/delivered/.test(t) && !/not delivered|undeliverable|attempt/.test(t)) return CATEGORY.DELIVERED;
  if (/out for delivery/.test(t)) return CATEGORY.OUT_FOR_DELIVERY;
  if (/attempt|undeliverable|alert|exception|held|hold|notice left|unable|delay|refused/.test(t)) return CATEGORY.EXCEPTION;
  if (/pre-?shipment|label created|shipping label|awaiting item|waiting for/.test(t)) return CATEGORY.PRE_SHIPMENT;
  if (/in transit|arrived|departed|accepted|processed|picked up|received|enroute|en route|moving|forward|usps in possession/.test(t)) return CATEGORY.IN_TRANSIT;
  return CATEGORY.UNKNOWN;
}

const place = (e) => [e.eventCity || e.city || e.EventCity, e.eventState || e.state || e.EventState, e.eventZIP || e.zip || e.EventZIPCode].filter(Boolean).join(' ').trim();

function normalizeTracking(raw, trackingNumber) {
  const info = raw?.TrackResults?.TrackInfo || raw?.TrackInfo || null;

  if (info) {
    const summary = typeof info.TrackSummary === 'string' ? info.TrackSummary : info.TrackSummary?.Event || '';
    const detail = [].concat(info.TrackDetail || []).map((d) => {
      if (typeof d === 'string') return { at: '', description: d, location: '' };
      return { at: [d.EventDate, d.EventTime].filter(Boolean).join(' '), description: d.Event || '', location: place(d) };
    });
    const status = info.Status || summary;
    return { trackingNumber, category: categoryOf(`${status} ${summary}`), status: status || 'Status unavailable', estimatedDelivery: info.ExpectedDeliveryDate || '', events: detail.slice(0, 30) };
  }

  const eventsRaw = raw?.trackingEvents || raw?.events || [];
  const events = eventsRaw.map((e) => ({
    at: e.eventTimestamp || e.eventDate || e.timestamp || '',
    description: e.eventType || e.event || e.description || '',
    location: place(e),
  }));
  const text = raw?.statusCategory || raw?.status || raw?.statusSummary || events[0]?.description || '';
  return {
    trackingNumber,
    category: categoryOf(`${raw?.statusCategory || ''} ${raw?.status || ''} ${raw?.statusSummary || ''} ${events[0]?.description || ''}`),
    status: raw?.statusSummary || raw?.status || String(text) || 'Status unavailable',
    estimatedDelivery: raw?.expectedDeliveryTimeStamp || raw?.expectedDeliveryDate || raw?.expectedDelivery || '',
    events: events.slice(0, 30),
  };
}

async function getTracking(trackingNumber) {
  const number = encodeURIComponent(String(trackingNumber).trim());
  const raw = await client.get(`${endpoints.tracking}/${number}`, { expand: 'DETAIL' });
  return normalizeTracking(raw, String(trackingNumber).trim());
}

const ORDER_STATUS_FOR = { [CATEGORY.IN_TRANSIT]: 'shipped', [CATEGORY.OUT_FOR_DELIVERY]: 'out_for_delivery', [CATEGORY.DELIVERED]: 'delivered' };
const ORDER_RANK = { placed: 0, processing: 1, shipped: 2, out_for_delivery: 3, delivered: 4 };

function nextOrderStatus(current, category) {
  const target = ORDER_STATUS_FOR[category];
  if (!target) return null;
  if (!(current in ORDER_RANK)) return null;
  return ORDER_RANK[target] > ORDER_RANK[current] ? target : null;
}

module.exports = { CATEGORY, categoryOf, normalizeTracking, getTracking, nextOrderStatus };
