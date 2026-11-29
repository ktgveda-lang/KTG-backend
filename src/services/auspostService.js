'use strict';
const { getAuspostConfig } = require('@config/gatewayConfig');

const baseUrlFor = (env) =>
  env === 'production'
    ? process.env.AUSPOST_PROD_BASE_URL || 'https://digitalapi.auspost.com.au/shipping/v1'
    : process.env.AUSPOST_TEST_BASE_URL || 'https://digitalapi.auspost.com.au/test/shipping/v1';

const request = async (method, path, { body, product } = {}) => {
  const { env, apiKey, password, accountNumbers } = await getAuspostConfig();

  if (!apiKey || !password) {
    throw new Error(
      'Australia Post is not configured: set the API key and password in Settings, or ' +
        'AUSPOST_API_KEY / AUSPOST_PASSWORD in .env',
    );
  }

  const accountNumber = product ? accountNumbers[product] : undefined;
  if (product && !accountNumber) {
    throw new Error(`No Australia Post account number configured for product "${product}"`);
  }

  const authHeader = 'Basic ' + Buffer.from(`${apiKey}:${password}`).toString('base64');

  const res = await fetch(`${baseUrlFor(env)}${path}`, {
    method,
    headers: {
      Authorization: authHeader,
      ...(accountNumber && { 'Account-Number': accountNumber }),
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const firstError = data?.errors?.[0];
    const error = new Error(
      firstError?.message || `Australia Post request failed with status ${res.status}`,
    );
    error.statusCode = res.status;
    error.code = firstError?.code || firstError?.error_code;
    error.details = data;
    throw error;
  }

  return data;
};

module.exports = {
  getDomesticParcelRates: async ({
    fromPostcode,
    toPostcode,
    weightGrams,
    lengthCm = 10,
    widthCm = 10,
    heightCm = 10,
    product = 'STANDARD',
  }) => {
    if (!fromPostcode || !toPostcode) {
      throw new Error('fromPostcode and toPostcode are required');
    }
    if (!weightGrams || weightGrams <= 0) {
      throw new Error('weightGrams must be a positive number');
    }

    const data = await request('POST', '/prices/items', {
      product,
      body: {
        from: { postcode: String(fromPostcode) },
        to: { postcode: String(toPostcode) },
        items: [
          {
            item_reference: 'item1',
            length: lengthCm,
            width: widthCm,
            height: heightCm,
            weight: Number((weightGrams / 1000).toFixed(3)),
          },
        ],
      },
    });

    const prices = data?.items?.[0]?.prices || [];

    return prices
      .map((p) => ({
        productId: p.product_id,
        productType: p.product_type,
        price: p.calculated_price,
        priceExGst: p.calculated_price_ex_gst,
        gst: p.calculated_gst,
      }))
      .sort((a, b) => a.price - b.price);
  },

  getWarehousePostcode: async () => {
    const { warehousePostcode } = await getAuspostConfig();
    return warehousePostcode;
  },

  getWarehouseAddress: async () => {
    const { warehouseAddress } = await getAuspostConfig();
    return warehouseAddress;
  },

  createShipment: async ({
    shipmentReference,
    from,
    to,
    productId,
    weightGrams,
    lengthCm = 10,
    widthCm = 10,
    heightCm = 10,
    product = 'STANDARD',
  }) => {
    if (!shipmentReference) throw new Error('shipmentReference is required');
    if (!from?.postcode) throw new Error('from.postcode is required');
    if (!to?.postcode) throw new Error('to.postcode is required');
    if (!productId) throw new Error('productId is required (get one from getDomesticParcelRates)');
    if (!weightGrams || weightGrams <= 0) throw new Error('weightGrams must be a positive number');

    const data = await request('POST', '/shipments', {
      product,
      body: {
        shipments: [
          {
            shipment_reference: String(shipmentReference),
            from,
            to,
            items: [
              {
                item_reference: 'item1',
                product_id: productId,
                length: lengthCm,
                width: widthCm,
                height: heightCm,
                weight: Number((weightGrams / 1000).toFixed(3)),
              },
            ],
          },
        ],
      },
    });

    return data.shipments[0];
  },
  getProductGroup: async (productId, product = 'STANDARD') => {
    const { accountNumbers } = await getAuspostConfig();
    const accountNumber = accountNumbers[product];
    if (!accountNumber) {
      throw new Error(`No Australia Post account number configured for product "${product}"`);
    }
    const data = await request('GET', `/accounts/${accountNumber}`, { product });
    const match = (data?.postage_products || []).find((p) => p.product_id === productId);
    if (!match?.group) {
      throw new Error(`Could not find a label group for Australia Post product "${productId}"`);
    }
    return match.group;
  },

  requestLabel: async ({
    shipmentId,
    group,
    product = 'STANDARD',
    layout = 'A4-1pp',
    branded = true,
  }) => {
    if (!shipmentId) throw new Error('shipmentId is required');
    if (!group) throw new Error('group is required');

    const data = await request('POST', '/labels', {
      product,
      body: {
        wait_for_label_url: true,
        preferences: [
          {
            type: 'PRINT',
            format: 'PDF',
            groups: [{ group, layout, branded, left_offset: 0, top_offset: 0 }],
          },
        ],
        shipments: [{ shipment_id: shipmentId }],
      },
    });

    const label = data?.labels?.[0];
    if (!label?.request_id) throw new Error('Australia Post did not return a label request');
    return { requestId: label.request_id, status: label.status, url: label.url || null };
  },

  getLabel: async (requestId, product = 'STANDARD') => {
    if (!requestId) throw new Error('requestId is required');
    const data = await request('GET', `/labels/${requestId}`, { product });
    const label = data?.labels?.[0] || data;
    return { requestId, status: label?.status, url: label?.url || null };
  },
};
