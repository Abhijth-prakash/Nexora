const Product = require("../models/Product");
const { Category, Subcategory } = require("../models/Category");
const elasticsearch = require("../src/elasticsearch/search");
const atlas = require("../src/atlasSearch/search");
const config = require("../config/config");
const mongoose = require("mongoose");
const MongoCatalogSearchService = require("./MongoCatalogSearchService");
const { createSearchCircuit } = require("../src/elasticsearch/searchCircuit");
const { ServiceUnavailableError } = require("../utils/errors");
const { MAX_CANDIDATES, MONGO_SEARCH_TIMEOUT } = require("../utils/catalogSearchLimits");

const primary = config.searchProvider === "atlas"
  ? createSearchCircuit((q, filters) => atlas.findCandidates(q, filters), "Atlas Search")
  : createSearchCircuit((q, filters) => elasticsearch.findCandidates(q, filters));

function mongoUnavailable(error) {
  return error instanceof mongoose.mongo.MongoNetworkError ||
    error instanceof mongoose.mongo.MongoOperationTimeoutError ||
    error instanceof mongoose.Error.MongooseServerSelectionError ||
    error instanceof mongoose.mongo.MongoServerSelectionError ||
    (error instanceof mongoose.mongo.MongoServerError && [50, 89, 91, 189, 262, 11600, 11602].includes(error.code));
}

const keyById = documents => new Map(documents.map(doc => [String(doc._id), doc]));
const validId = id => typeof id === "string" && /^[a-f\d]{24}$/i.test(id);

class CatalogSearchService {
  static async productStages(q, filters) {
    const hits = await primary(q, { ...filters, listing: true });
    const ids = (hits ?? []).filter(hit => hit.kind === "product" && validId(hit.entityId))
      .map(hit => new mongoose.Types.ObjectId(hit.entityId));
    return MongoCatalogSearchService.productStages(q, ids);
  }

  static async suggest({ q, limit, page = 1, category, subCategory, sort }) {
    const filters = { category: category?.toLowerCase(), subCategory: subCategory?.toLowerCase(), sort };
    const primaryHits = await primary(q, filters);
    try {
      let results = primaryHits?.length ? await this.#hydrate(primaryHits, filters) : [];
      // Descriptions and newly published records can be absent from the search index.
      if (!results.length) {
        const hits = await MongoCatalogSearchService.findCandidates(q, filters);
        if (!hits.length) return [];
        results = await this.#hydrate(hits, filters);
      }
      const start = (page - 1) * limit;
      return results.slice(start, start + limit);
    } catch (error) {
      if (!mongoUnavailable(error)) throw error;
      throw ServiceUnavailableError.fromProvider("MongoDB", error);
    }
  }

  static async #hydrate(hits, filters) {
    const candidates = hits.filter(hit => validId(hit?.entityId));
    const ids = kind => candidates.filter(hit => hit.kind === kind).map(hit => hit.entityId);

    const products = await Product.find({ _id: { $in: ids("product") }, visible: true })
      .select("name brand color images price stock createdAt category subCategory variants._id variants.color variants.images variants.price variants.stock")
      .setOptions({ maxTimeMS: MONGO_SEARCH_TIMEOUT, timeoutMS: MONGO_SEARCH_TIMEOUT }).lean();
    const subcategories = await Subcategory.find({
      _id: { $in: [...ids("subcategory"), ...products.map(product => product.subCategory)] }, isVisible: true,
    }).select("name category").setOptions({ maxTimeMS: MONGO_SEARCH_TIMEOUT, timeoutMS: MONGO_SEARCH_TIMEOUT }).lean();
    const categories = await Category.find({
      _id: { $in: [...ids("category"), ...products.map(product => product.category), ...subcategories.map(sub => sub.category)] },
      isVisible: true,
    }).select("name image.url").setOptions({ maxTimeMS: MONGO_SEARCH_TIMEOUT, timeoutMS: MONGO_SEARCH_TIMEOUT }).lean();

    return this.publicSuggestions(candidates, { products, subcategories, categories }, MAX_CANDIDATES, filters);
  }

  static publicSuggestions(hits, { products, subcategories, categories }, limit, filters = {}) {
    const byProduct = keyById(products);
    const bySubcategory = keyById(subcategories);
    const byCategory = keyById(categories);
    const categoryFor = id => String(id) !== config.UncategorisedId && byCategory.get(String(id));
    const seen = new Set();
    const results = [];

    for (const hit of hits) {
      const id = hit.entityId;
      const key = `${hit.kind}:${id}`;
      if (seen.has(key)) continue;

      let item;
      if (hit.kind === "product") {
        const product = byProduct.get(id);
        const subcategory = product && bySubcategory.get(String(product.subCategory));
        if (!product || !categoryFor(product.category) || !subcategory ||
            String(subcategory.category) !== String(product.category)) continue;
        if (filters.category && String(product.category) !== filters.category) continue;
        if (filters.subCategory && String(product.subCategory) !== filters.subCategory) continue;
        const variant = hit.variantId && product.variants?.find(value => String(value._id) === hit.variantId);
        if (hit.variantId && !variant) continue;
        const offer = variant || product;
        item = {
          kind: "product", productId: id, variantId: variant ? hit.variantId : null, name: product.name,
          detail: [product.brand, offer.color].filter(Boolean).join(" · "),
          thumbnail: offer.images?.[0] ?? product.images?.[0] ?? null,
          price: offer.price, inStock: offer.stock > 0,
        };
      } else if (hit.kind === "category") {
        const category = categoryFor(id);
        if (!category || filters.subCategory || (filters.category && id !== filters.category)) continue;
        item = { kind: "category", categoryId: id, name: category.name, thumbnail: category.image?.url || null };
      } else if (hit.kind === "subcategory") {
        const subcategory = bySubcategory.get(id);
        const category = subcategory && categoryFor(subcategory.category);
        if (!category || (filters.category && String(category._id) !== filters.category) ||
            (filters.subCategory && id !== filters.subCategory)) continue;
        item = { kind: "subcategory", categoryId: String(category._id), subCategoryId: id, name: subcategory.name, detail: category.name };
      }

      if (!item) continue;
      seen.add(key);
      results.push(item);
      if (results.length === limit) break;
    }
    if (!filters.sort) return results;

    const productResults = results.filter(item => item.kind === "product");
    productResults.sort((a, b) => {
      if (filters.sort === "new") return (byProduct.get(b.productId).createdAt ?? 0) - (byProduct.get(a.productId).createdAt ?? 0);
      return filters.sort === "low" ? a.price - b.price : b.price - a.price;
    });
    let index = 0;
    return results.map(item => item.kind === "product" ? productResults[index++] : item);
  }
}

module.exports = CatalogSearchService;
