'use strict';
const client = require('./client');
const endpoints = require('./endpoints');

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
const zip5 = (z) => String(z || '').replace(/\D/g, '').slice(0, 5);

const party = (a) =>
  clean({
    Name: String(a.firm || a.name || `${a.firstName || ''} ${a.lastName || ''}`.trim() || 'Customer').slice(0, 35),
    AttentionName: String(`${a.firstName || ''} ${a.lastName || ''}`.trim() || a.name || a.firm || 'Customer').slice(0, 35),
    Phone: a.phone ? { Number: String(a.phone).replace(/\D/g, '').slice(-10) || '0000000000' } : undefined,
    Address: clean({
      AddressLine: [a.line1, a.line2].filter(Boolean).map((l) => String(l).slice(0, 35)),
      City: String(a.city || '').slice(0, 30),
      StateProvinceCode: String(a.state || '').toUpperCase().slice(0, 2),
      PostalCode: zip5(a.zip),
      CountryCode: String(a.country || 'US').toUpperCase().slice(0, 2),
    }),
  });

async function createLabel({ from, to, weightOz, lengthIn, widthIn, heightIn, serviceCode = '03', description = 'Clothing / Apparel' }) {
  const shipperNumber = process.env.UPS_ACCOUNT_NUMBER;
  if (!shipperNumber) {
    throw new client.UpsError('UPS_ACCOUNT_NUMBER is not set in the server .env', { code: 'account_missing' });
  }

  const weightLb = Math.max(0.1, Math.round(((Number(weightOz) || 16) / 16) * 100) / 100);
  const len = Math.max(1, Math.round(Number(lengthIn) || 12));
  const wid = Math.max(1, Math.round(Number(widthIn) || 9));
  const hgt = Math.max(1, Math.round(Number(heightIn) || 2));

  const shipperParty = party(from);
  shipperParty.ShipperNumber = shipperNumber;

  const payload = {
    ShipmentRequest: {
      Request: {
        SubVersion: '1801',
        RequestOption: 'nonvalidate',
        TransactionReference: {
          CustomerContext: 'JR Security Outbound Shipment',
        },
      },
      Shipment: {
        Description: String(description).slice(0, 50),
        Shipper: shipperParty,
        ShipTo: party(to),
        ShipFrom: party(from),
        PaymentInformation: {
          ShipmentCharge: {
            Type: '01',
            BillShipper: {
              AccountNumber: shipperNumber,
            },
          },
        },
        Service: {
          Code: String(serviceCode),
        },
        Package: [
          {
            Description: String(description).slice(0, 35),
            Packaging: {
              Code: '02',
              Description: 'Customer Supplied Package',
            },
            Dimensions: {
              UnitOfMeasurement: { Code: 'IN' },
              Length: String(len),
              Width: String(wid),
              Height: String(hgt),
            },
            PackageWeight: {
              UnitOfMeasurement: { Code: 'LBS' },
              Weight: String(weightLb),
            },
          },
        ],
      },
      LabelSpecification: {
        LabelImageFormat: {
          Code: 'PDF',
        },
        LabelStockSize: {
          Height: '6',
          Width: '4',
        },
      },
    },
  };

  let res;
  try {
    res = await client.post(endpoints.ship, payload);
  } catch (error) {
    error.ambiguous = !(error.status >= 400 && error.status < 500) && error.code !== 'circuit_open' && error.code !== 'rate_limited';
    throw error;
  }

  const results = res?.ShipmentResponse?.ShipmentResults;
  const packageResult = Array.isArray(results?.PackageResults) ? results.PackageResults[0] : results?.PackageResults;
  const trackingNumber = packageResult?.TrackingNumber || results?.ShipmentIdentificationNumber;

  if (!trackingNumber) {
    const e = new client.UpsError('UPS answered without a tracking number', { code: 'label_incomplete' });
    e.ambiguous = true;
    throw e;
  }

  const graphicImage = packageResult?.ShippingLabel?.GraphicImage;
  const pdfBuffer = graphicImage ? Buffer.from(graphicImage, 'base64') : null;

  const charges =
    results?.NegotiatedRateCharges?.TotalCharge?.MonetaryValue ||
    results?.ShipmentCharges?.TotalCharges?.MonetaryValue;

  return {
    trackingNumber: String(trackingNumber),
    shipmentId: results?.ShipmentIdentificationNumber || String(trackingNumber),
    postage: Number(charges) || undefined,
    pdf: pdfBuffer,
    meta: results,
  };
}

async function cancelLabel(shipmentIdentificationNumber) {
  if (!shipmentIdentificationNumber) throw new client.UpsError('Shipment identification number required to cancel label', { code: 'missing_id' });
  const path = `${endpoints.void}/${encodeURIComponent(shipmentIdentificationNumber)}`;
  return client.del(path, { noRetry: true });
}

module.exports = { createLabel, cancelLabel, party };

