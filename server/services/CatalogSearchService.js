const Product = require("../models/Product");
const { Category, Subcategory } = require("../models/Category");
const provider = require("../src/elasticsearch/search");
const config = require("../config/config");

const keyById = documents => new Map(documents.map(doc => [String(doc._id), doc]));
const validId = id => typeof id === "string" && /^[a-f\d]{24}$/i.test(id);

class CatalogSearchService {
  static async suggest({ q, limit }) {
    const hits = await provider.findCandidates(q);
    if (!hits.length) return [];
    return this.#hydrate(hits, limit);
  }

  static async #hydrate(hits, limit) {
    const candidates = hits.filter(hit => validId(hit?.entityId));
    const ids = kind => candidates.filter(hit => hit.kind === kind).map(hit => hit.entityId);

    const products = await Product.find({ _id: { $in: ids("product") }, visible: true })
      .select("name brand color images price stock category subCategory variants._id variants.color variants.images variants.price variants.stock")
      .maxTimeMS(350).lean();
    const subcategories = await Subcategory.find({
      _id: { $in: [...ids("subcategory"), ...products.map(product => product.subCategory)] }, isVisible: true,
    }).select("name category").maxTimeMS(350).lean();
    const categories = await Category.find({
      _id: { $in: [...ids("category"), ...products.map(product => product.category), ...subcategories.map(sub => sub.category)] },
      isVisible: true,
    }).select("name image.url").maxTimeMS(350).lean();

    return this.publicSuggestions(candidates, { products, subcategories, categories }, limit);
  }

  static publicSuggestions(hits, { products, subcategories, categories }, limit) {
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
        if (!category) continue;
        item = { kind: "category", categoryId: id, name: category.name, thumbnail: category.image?.url || null };
      } else if (hit.kind === "subcategory") {
        const subcategory = bySubcategory.get(id);
        const category = subcategory && categoryFor(subcategory.category);
        if (!category) continue;
        item = { kind: "subcategory", categoryId: String(category._id), subCategoryId: id, name: subcategory.name, detail: category.name };
      }

      if (!item) continue;
      seen.add(key);
      results.push(item);
      if (results.length === limit) break;
    }
    return results;
  }
}

module.exports = CatalogSearchService;
