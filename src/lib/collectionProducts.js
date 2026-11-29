'use strict';
const Collection = require('@models/Collection');
const Product = require('@models/Product');

const toIdStrings = (ids) => [...new Set((ids || []).filter(Boolean).map(String))];

function diffIds(nextIds, prevIds) {
  const next = new Set(toIdStrings(nextIds));
  const prev = new Set(toIdStrings(prevIds));
  return {
    added: [...next].filter((id) => !prev.has(id)),
    removed: [...prev].filter((id) => !next.has(id)),
  };
}

async function syncProductsOfCollection(collectionId, nextProductIds, prevProductIds = []) {
  const { added, removed } = diffIds(nextProductIds, prevProductIds);

  await Promise.all([
    added.length &&
      Product.updateMany({ _id: { $in: added } }, { $addToSet: { collections: collectionId } }),
    removed.length &&
      Product.updateMany({ _id: { $in: removed } }, { $pull: { collections: collectionId } }),
  ].filter(Boolean));
}

async function syncCollectionsOfProduct(productId, nextCollectionIds, prevCollectionIds = []) {
  const { added, removed } = diffIds(nextCollectionIds, prevCollectionIds);

  await Promise.all([
    added.length &&
      Collection.updateMany({ _id: { $in: added } }, { $addToSet: { products: productId } }),
    removed.length &&
      Collection.updateMany({ _id: { $in: removed } }, { $pull: { products: productId } }),
  ].filter(Boolean));
}

async function detachProduct(productId) {
  await Collection.updateMany({ products: productId }, { $pull: { products: productId } });
}

async function detachCollection(collectionId) {
  await Product.updateMany({ collections: collectionId }, { $pull: { collections: collectionId } });
}

module.exports = {
  syncProductsOfCollection,
  syncCollectionsOfProduct,
  detachProduct,
  detachCollection,
};
