// Ingredient Admin Controller – CRUD for ingredient cards stored inside Product documents
// We treat ingredient cards as a sub‑array (product.ingredientCards).
// For simplicity, the API works on a specific product (productId) and an index within the array.

const Product = require('@models/Product');
const response = require('@responses');

module.exports = {
  // Get all ingredient cards across all products (flattened list)
  getAll: async (req, res) => {
    try {
      const products = await Product.find({ ingredientCards: { $exists: true, $ne: [] } })
        .select('name ingredientCards')
        .lean();
      const all = products.flatMap(p => p.ingredientCards.map(card => ({ ...card, productId: p._id, productName: p.name })));
      return response.ok(res, { data: all });
    } catch (error) {
      return response.error(res, error);
    }
  },

  // Add a new ingredient card to a product
  add: async (req, res) => {
    const { productId, title, text, icon } = req.body;
    if (!productId) return response.badReq(res, { message: 'productId required' });
    try {
      const product = await Product.findById(productId);
      if (!product) return response.notFound(res, { message: 'Product not found' });
      product.ingredientCards.push({ title, text, icon });
      await product.save();
      return response.created(res, { message: 'Ingredient card added', data: product.ingredientCards });
    } catch (error) {
      return response.error(res, error);
    }
  },

  // Update an existing ingredient card (by productId and index)
  update: async (req, res) => {
    const { productId, index } = req.params; // index is numeric position in the array
    const { title, text, icon } = req.body;
    if (!productId) return response.badReq(res, { message: 'productId required' });
    try {
      const product = await Product.findById(productId);
      if (!product) return response.notFound(res, { message: 'Product not found' });
      const idx = parseInt(index, 10);
      if (isNaN(idx) || idx < 0 || idx >= (product.ingredientCards?.length || 0)) {
        return response.badReq(res, { message: 'Invalid ingredient index' });
      }
      const card = product.ingredientCards[idx];
      if (title !== undefined) card.title = title;
      if (text !== undefined) card.text = text;
      if (icon !== undefined) card.icon = icon;
      await product.save();
      return response.ok(res, { message: 'Ingredient card updated', data: card });
    } catch (error) {
      return response.error(res, error);
    }
  },

  // Delete an ingredient card (by productId and index)
  remove: async (req, res) => {
    const { productId, index } = req.params;
    if (!productId) return response.badReq(res, { message: 'productId required' });
    try {
      const product = await Product.findById(productId);
      if (!product) return response.notFound(res, { message: 'Product not found' });
      const idx = parseInt(index, 10);
      if (isNaN(idx) || idx < 0 || idx >= (product.ingredientCards?.length || 0)) {
        return response.badReq(res, { message: 'Invalid ingredient index' });
      }
      product.ingredientCards.splice(idx, 1);
      await product.save();
      return response.ok(res, { message: 'Ingredient card removed' });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
