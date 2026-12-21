const CatalogSearchService = require("./CatalogSearchService");
const { Types } = require("mongoose");
const {Category,Subcategory} = require("../models/Category")
const { AuthorizationError, NotFoundError, ConflictError } = require("../utils/errors")
const logger = require("../utils/logger")
const Product = require('../models/Product')
const config = require('../config/config')
const Review = require('../models/Review')
const Order = require('../models/Order')
 

const deliveredPurchaseFilter = (user, productId, variantId) => ({
  user,
  orderStatus: "delivered",
  paymentStatus: { $in: ["paid", "partially_refunded", "cod"] },
  items: {
    $elemMatch: {
      product: productId,
      status: "active",
      ...(variantId ? { variantId } : {}),
    },
  },
});

const reviewScope = (user, productId, variantId) => ({
  user,
  product: productId,
  variant: variantId || null,
});

async function catalogScope(slug, subCategory, category) {
  const [hiddenCategories, hiddenSubcategories] = await Promise.all([
    Category.distinct("_id", { isVisible: false }),
    Subcategory.distinct("_id", { isVisible: false }),
  ]);
  if (Types.ObjectId.isValid(config.UncategorisedId)) {
    hiddenCategories.push(new Types.ObjectId(config.UncategorisedId));
  }
  const conditions = [
    ...(slug ? [{ category: new Types.ObjectId(slug) }] : []),
    ...(category ? [{ category: new Types.ObjectId(category) }] : []),
    ...(subCategory ? [{ subCategory: new Types.ObjectId(subCategory) }] : []),
  ];
  return {
    visible: true,
    category: { $nin: hiddenCategories },
    subCategory: { $nin: hiddenSubcategories },
    ...(conditions.length ? { $and: conditions } : {}),
  };
}

// The storefront sells the base product as well as separately priced variants.
// Promotions are calculated at checkout. The catalog uses each offer's listed price.
const catalogPrices = { $concatArrays: [["$price"], { $ifNull: ["$variants.price", []] }] };

class UserproductService{

    //getproducts
 static async getProducts(
    limit,
    slug,
    page,
    subCategory,
    category,
    brand,
    minprice,
    maxprice,
    sort,
    freeOnly = false,
    q
) {
    const scope = await catalogScope(slug, subCategory, category);
    if (brand?.length) scope.brand = { $in: brand };

    const priceConditions = [
      ...(Number(minprice) > 0 ? [{ $gte: ["$$price", Number(minprice)] }] : []),
      ...(freeOnly ? [{ $eq: ["$$price", 0] }]
        : Number(maxprice) > 0 ? [{ $lte: ["$$price", Number(maxprice)] }] : []),
    ];
    const matchingPrices = priceConditions.length
      ? { $filter: { input: catalogPrices, as: "price", cond: { $and: priceConditions } } }
      : catalogPrices;
    const products = await Product.aggregate([
      { $match: scope },
      ...(q ? await CatalogSearchService.productStages(q, { category: slug || category, subCategory }) : []),
      { $set: { matchingPrices } },
      { $match: { "matchingPrices.0": { $exists: true } } },
      { $set: { catalogPrice: sort === "high" ? { $max: "$matchingPrices" } : { $min: "$matchingPrices" } } },
      { $sort: sort === "low" ? { catalogPrice: 1, _id: 1 }
        : sort === "high" ? { catalogPrice: -1, _id: 1 } : { createdAt: -1, _id: 1 } },
      { $skip: (Number(page) - 1) * Number(limit) },
      { $limit: Number(limit) },
      { $set: {
        catalogVariantId: { $cond: [
          { $eq: ["$catalogPrice", "$price"] }, null,
          { $first: { $map: {
            input: { $filter: {
              input: { $ifNull: ["$variants", []] }, as: "variant",
              cond: { $eq: ["$$variant.price", "$catalogPrice"] },
            } },
            as: "variant", in: "$$variant._id",
          } } },
        ] },
      } },
      { $unset: "matchingPrices" },
    ]);
    await Product.populate(products, [{ path: "category", select: "name" }, { path: "subCategory", select: "name" }]);
    return Review.withRatings(products);
 }

 static async getCatalogFacets(slug, subCategory, category) {
    const scope = await catalogScope(slug, subCategory, category);
    const [facets] = await Product.aggregate([
      { $match: scope },
      { $project: { brand: 1, minimum: { $min: catalogPrices }, maximum: { $max: catalogPrices } } },
      { $group: { _id: null, minPrice: { $min: "$minimum" }, maxPrice: { $max: "$maximum" }, brands: { $addToSet: "$brand" } } },
      { $project: { _id: 0 } },
    ]);
    return facets
      ? { ...facets, brands: facets.brands.filter(brand => typeof brand === "string" && brand.trim()).sort() }
      : { minPrice: null, maxPrice: null, brands: [] };
 }


    //get product by id
    static async getProductByid(id) {
      try {
        const product = await Product.findOne({ _id: id, ...await catalogScope() });
    
        if (!product) {
          throw new NotFoundError("Product not found");
        }
        logger.info(`fetched product ${product.name} for user`)
        const populated = await product.populateDetails();
        const [result] = await Review.withRatings([populated.toObject()]);
        return result;
      } catch (error) {
        logger.error('failed to get product',error)
        throw error;
      }
    }



    //get categories
    static async getCategories(limit){
        try{
            const currentlimit = Number(limit) || 6
            const query ={}
            query.isVisible = true


            const category = await Category.find(query).limit(currentlimit)

            if(category.length ===0){
                throw new NotFoundError('category not found')
            }

            logger.info('categories fetched for userside')
            return category

        }catch(error){
            logger.error('failed to fetch categories')
            throw error
        }
    }


    //get category tree

    static async getCategoryTree() {
    const [categories, subcategories] = await Promise.all([
        Category.find({ isVisible: true }).sort({ name: 1 }).select('name slug').lean(),
        Subcategory.find({ isVisible: true }).select('name slug category').lean(),
    ])

    const subMap = {}
    subcategories.forEach(s => {
        (subMap[s.category] ||= []).push(s)
    })

    return categories.map(c => ({ ...c, subCategories: subMap[c._id] || [] }))
}



//creating review
static async createReview(user, data) {
  try {
    const { productId, variantId = null, review, rating } = data;

    const purchased = await Order.exists(deliveredPurchaseFilter(user, productId, variantId));

    if (!purchased) {
      throw new AuthorizationError(
        variantId
          ? "You can only review a variant you’ve purchased after it has been delivered."
          : "You can only review a product you’ve purchased after it has been delivered."
      );
    }

    const existing = await Review.exists(reviewScope(user, productId, variantId));

    if (existing) {
      throw new ConflictError(
        variantId
          ? "You have already reviewed this variant"
          : "You have already reviewed this product"
      );
    }

    
    return await Review.create({
      product: productId,
      variant: variantId || null,
      user: user,
      rating,
      review,
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new ConflictError("You have already reviewed this item");
    }

    logger.error("failed to add review", error);
    throw error;
  }
}

//updating review
static async updateReview(user, reviewId, data) {
  const { review, rating } = data;
  const logContext = { userId: user, reviewId };

  try {
    logger.info("updating review", {
      ...logContext,
      fields: ["review", "rating"].filter((k) => data[k] !== undefined),
    });

    const updated = await Review.findOneAndUpdate(
      { _id: reviewId, user: user },
      {
        $set: {
          ...(review !== undefined && { review }),
          ...(rating !== undefined && { rating }),
        },
      },
      { new: true, runValidators: true }
    );

    if (!updated) {
      logger.warn("review not found or not owned by user", logContext);
      throw new NotFoundError("Review not found");
    }

    logger.info("review updated", {
      ...logContext,
      productId: updated.product,
      variantId: updated.variant,
    });

    return updated;
  } catch (error) {
    // NotFoundError is already logged as a warning above.
    if (!(error instanceof NotFoundError)) {
      logger.error("failed to update review", {
        ...logContext,
        error: error.message,
        stack: error.stack,
      });
    }
    throw error;
  }
}

//getReviews
static async getReviews(productId, { variantId = null, page = 1, limit = 10 } = {}) {
  try {
    const filter = { product: productId };

    if (variantId) filter.variant = variantId;

    const skip = (page - 1) * limit;

    const [reviews, total] = await Promise.all([
      Review.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate("user", "name")
        .lean(),
      Review.countDocuments(filter),
    ]);

    
    return {
      reviews,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasMore: skip + reviews.length < total,
      },
    };
  } catch (error) {
    logger.error("failed to get reviews", error);
    throw error;
  }
}



// Check the same purchase and duplicate rules used when creating a review.
static async checkReviewEligibility(userId, productId, variantId = null) {
  try {
    const [hasPurchased, hasReviewed] = await Promise.all([
      Order.exists(deliveredPurchaseFilter(userId, productId, variantId)),
      Review.exists(reviewScope(userId, productId, variantId)),
    ]);

    const eligibility = {
      hasPurchased: !!hasPurchased,
      hasReviewed: !!hasReviewed,
      canReview: !!hasPurchased && !hasReviewed,
    };

    logger.info("Review eligibility checked successfully", {
      userId,
      productId,
      ...eligibility,
    });

    return eligibility;

  } catch (error) {
    logger.error("Failed to check review eligibility", {
      userId,
      productId,
      error: error.message,
      stack: error.stack,
    });

    throw error;
  }
}


}

module.exports = UserproductService