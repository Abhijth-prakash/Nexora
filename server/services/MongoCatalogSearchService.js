const { Types } = require("mongoose");
const Product = require("../models/Product");
const { Category, Subcategory } = require("../models/Category");
const config = require("../config/config");
const escapeRegex = require("../utils/escapeRegex");
const { MAX_CANDIDATES, MONGO_SEARCH_TIMEOUT } = require("../utils/catalogSearchLimits");

const id = value => new Types.ObjectId(value);
const regex = pattern => new RegExp(pattern, "i");
const regexMatch = (field, pattern) => ({ $regexMatch: { input: { $ifNull: [field, ""] }, regex: pattern } });

function productMatches(substring, exact, categories, children) {
  return [
    { name: substring }, { description: substring }, { brand: substring },
    { sku: exact }, { "variants.sku": exact },
    { category: { $in: categories } }, { subCategory: { $in: children } },
  ];
}

function nameRank(exact, prefix, substring, otherRank) {
  return { $switch: { branches: [
    { case: regexMatch("$name", exact), then: 0 },
    { case: regexMatch("$name", prefix), then: 1 },
    { case: regexMatch("$name", substring), then: 2 },
  ], default: otherRank } };
}

function joinVisible(model, field, as) {
  return [
    { $lookup: {
      from: model.collection.name, localField: field, foreignField: "_id", as,
      pipeline: [{ $match: { isVisible: true } }, { $project: { category: 1 } }],
    } },
    { $unwind: `$${as}` },
  ];
}

const bounded = [
  { $sort: { rank: 1, _id: 1 } },
  { $limit: MAX_CANDIDATES },
  { $project: { rank: 1, variantId: 1 } },
];
const aggregate = (model, pipeline) => model.aggregate(pipeline).option({ maxTimeMS: MONGO_SEARCH_TIMEOUT, timeoutMS: MONGO_SEARCH_TIMEOUT }).exec();

class MongoCatalogSearchService {
  // Apply the full query before catalog sorting and pagination. Autocomplete
  // candidates alone are bounded and omit descriptions and recent additions.
  static async productStages(q, indexedIds) {
    const literal = escapeRegex(q);
    const substring = regex(literal);
    const exact = regex(`^${literal}$`);
    const [categories, children] = await Promise.all([
      Category.distinct("_id", { isVisible: true, $or: [{ name: substring }, { description: substring }] }),
      Subcategory.distinct("_id", { isVisible: true, name: substring }),
    ]);
    return [
      { $match: { $or: [
        { _id: { $in: indexedIds } }, ...productMatches(substring, exact, categories, children),
      ] } },
      ...joinVisible(Category, "category", "parent"),
      ...joinVisible(Subcategory, "subCategory", "child"),
      { $match: { $expr: { $eq: ["$category", "$child.category"] } } },
      { $unset: ["parent", "child"] },
    ];
  }

  static async findCandidates(q, { category, subCategory } = {}) {
    const literal = escapeRegex(q.trim());
    const substring = regex(literal);
    const exact = regex(`^${literal}$`);
    const prefix = regex(`^${literal}`);
    const taxonomyRank = nameRank(exact, prefix, substring, 3);
    const excluded = Types.ObjectId.isValid(config.UncategorisedId)
      ? { $ne: id(config.UncategorisedId) } : null;
    const [matchingCategories, namedSubcategories] = await Promise.all([
      aggregate(Category, [
        { $match: {
          isVisible: true, ...(excluded && { _id: excluded }),
          ...(category && { _id: { $eq: id(category), ...excluded } }),
          $or: [{ name: substring }, { description: substring }],
        } },
        { $set: { rank: taxonomyRank } },
        ...bounded,
      ]),
      aggregate(Subcategory, [
        { $match: {
          isVisible: true, name: substring,
          ...(subCategory && { _id: id(subCategory) }),
          ...(category && { category: id(category) }),
          ...(excluded && { category: { ...excluded, ...(category && { $eq: id(category) }) } }),
        } },
        ...joinVisible(Category, "category", "parent"),
        { $set: { rank: taxonomyRank } },
        ...bounded,
      ]),
    ]);
    const categoryIds = matchingCategories.map(row => row._id);
    const subcategoryIds = namedSubcategories.map(row => row._id);

    const [products, relatedSubcategories] = await Promise.all([
      aggregate(Product, [
        { $match: {
          visible: true,
          ...(subCategory && { subCategory: id(subCategory) }),
          ...(category || excluded ? { category: { ...excluded, ...(category && { $eq: id(category) }) } } : {}),
          $or: productMatches(substring, exact, categoryIds, subcategoryIds),
        } },
        { $project: { name: 1, sku: 1, "variants.sku": 1, "variants._id": 1, category: 1, subCategory: 1 } },
        ...joinVisible(Category, "category", "parent"),
        ...joinVisible(Subcategory, "subCategory", "child"),
        { $match: { $expr: { $eq: ["$category", "$child.category"] } } },
        { $set: { matchedVariant: { $first: { $filter: {
          input: { $ifNull: ["$variants", []] }, as: "variant",
          cond: regexMatch("$$variant.sku", exact), limit: 1,
        } } } } },
        { $set: {
          variantId: "$matchedVariant._id",
          rank: { $cond: [
            { $or: [regexMatch("$sku", exact), { $ne: [{ $ifNull: ["$matchedVariant", null] }, null] }] },
            -1, nameRank(exact, prefix, substring, 3),
          ] },
        } },
        ...bounded,
      ]),
      categoryIds.length ? aggregate(Subcategory, [
        { $match: {
          isVisible: true, category: { $in: categoryIds }, _id: { $nin: subcategoryIds, ...(subCategory && { $eq: id(subCategory) }) },
        } },
        { $set: { rank: { $literal: 4 } } },
        ...bounded,
      ]) : [],
    ]);

    return [
      ...(subCategory ? [] : matchingCategories).map(row => ({ ...row, kind: "category" })),
      ...namedSubcategories.concat(relatedSubcategories).map(row => ({ ...row, kind: "subcategory" })),
      ...products.map(row => ({ ...row, kind: "product" })),
    ].sort((a, b) => a.rank - b.rank)
      .slice(0, MAX_CANDIDATES)
      .map(row => ({
        kind: row.kind, entityId: String(row._id),
        ...(row.variantId && { variantId: String(row.variantId) }),
      }));
  }
}

module.exports = MongoCatalogSearchService;
