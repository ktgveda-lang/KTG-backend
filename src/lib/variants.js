'use strict';

function resolveVariant(product, variant) {
  const label = variant?.label;
  const colors = product.colors || [];

  if (colors.length) {
    const color = colors.find((c) => c.name === variant?.color);
    if (!variant?.color) return { error: 'Please choose a color first' };
    if (!color) return { error: `Color "${variant.color}" is not available for this product` };
    const image = color.images?.[0] || '';
    if ((color.sizes || []).length) {
      if (!label) return { error: 'Please choose a size first' };
      const option = color.sizes.find((o) => o.label === label);
      if (!option) return { error: `Size "${label}" is not available in ${color.name}` };
      return {
        variant: { type: 'Size', label: option.label, color: color.name },
        unitPrice: option.price > 0 ? option.price : product.finalPrice,
        stock: option.stock,
        image,
      };
    }
    return { variant: { color: color.name }, unitPrice: product.finalPrice, stock: color.stock, image };
  }

  if (label) {
    for (const group of product.variants || []) {
      const option = (group.options || []).find((o) => o.label === label);
      if (option) {
        return {
          variant: { type: group.type, label: option.label },
          unitPrice: option.price > 0 ? option.price : product.finalPrice,
          stock: option.stock,
        };
      }
    }
    return { error: `Option "${label}" is not available for this product` };
  }
  if ((product.variants || []).some((g) => (g.options || []).length)) {
    return { error: 'Please choose an option (e.g. size) first' };
  }
  return { variant: {}, unitPrice: product.finalPrice, stock: product.stock };
}

module.exports = { resolveVariant };
