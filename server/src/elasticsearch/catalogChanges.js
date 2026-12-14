const Product = require("../../models/Product");
const { Category, Subcategory } = require("../../models/Category");
const { CatalogIndexError } = require("./errors");

const models = { product: Product, category: Category, subcategory: Subcategory };
const kinds = Object.fromEntries(Object.entries(models).map(([kind, model]) => [model.collection.name, kind]));
const pipeline = [{ $match: {
  "ns.coll": { $in: Object.keys(kinds) },
  operationType: { $in: ["insert", "update", "replace", "delete"] },
} }];

function watchCatalog(db, options) {
  return db.watch(pipeline, { maxAwaitTimeMS: 1000, ...options });
}

async function captureCatalogResumeToken(db) {
  const stream = watchCatalog(db);
  try {
    // Open the cursor before the backfill reads any catalog records.
    await stream.tryNext();
    if (!stream.resumeToken) throw new CatalogIndexError("MongoDB did not return a catalog change-stream resume token");
    return stream.resumeToken;
  } catch (error) {
    if (error.code === 13) {
      throw new CatalogIndexError("MongoDB user lacks permission to watch database changes", { mongoCode: 13 });
    }
    if (error.code === 40573) {
      throw new CatalogIndexError("MongoDB change streams require a replica set or sharded cluster", { mongoCode: 40573 });
    }
    throw error;
  } finally {
    await stream.close();
  }
}

module.exports = { models, kinds, watchCatalog, captureCatalogResumeToken };
