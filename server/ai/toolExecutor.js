
const mongoose = require("mongoose");
const UserproductService = require("../services/UserproductService");
const Review = require("../models/Review");
const Product = require("../models/Product");
const logger = require("../utils/logger");
const config = require("../config/config");

const {
    ValidationError,
    NotFoundError
} = require("../utils/errors");

const MAX_PRODUCTS = 5;
const MAX_REVIEWS = 5;

class ToolExecutor {

    // Execute requested AI tool
    static async execute(toolName, args = {}) {
        try {

            if (
                !args ||
                typeof args !== "object" ||
                Array.isArray(args)
            ) {
                throw new ValidationError("Invalid tool arguments");
            }

            logger.info("Executing AI tool", {
                toolName
            });

            switch (toolName) {

                case "get_products":
                    return await this.getProducts(args);

                case "get_product_details":
                    return await this.getProductDetails(args);

                case "get_categories":
                    return await this.getCategories();

                case "get_product_reviews":
                    return await this.getProductReviews(args);

                default:
                    throw new ValidationError("Unknown AI tool");
            }

        } catch (error) {

            logger.error("AI tool execution failed", {
                toolName,
                error: error.message
            });

            throw error;
        }
    }


    // Retrieve products using existing service
    static async getProducts(args) {

        const {
            category = "",
            subCategory = "",
            brands = [],
            minPrice = 0,
            maxPrice = 0,
            sort = "new"
        } = args;


        // Validate brands
        if (
            !Array.isArray(brands) ||
            brands.length > 10 ||
            brands.some(brand =>
                typeof brand !== "string" ||
                brand.length > 100
            )
        ) {
            throw new ValidationError("Invalid brands");
        }


        // Validate price range
        if (
            !Number.isFinite(minPrice) ||
            !Number.isFinite(maxPrice) ||
            minPrice < 0 ||
            maxPrice < 0 ||
            (maxPrice > 0 && maxPrice < minPrice)
        ) {
            throw new ValidationError("Invalid price range");
        }


        // Validate sorting
        if (!["low", "high", "new"].includes(sort)) {
            throw new ValidationError("Invalid sort option");
        }


        // Retrieve public categories
        const categories = await this.getCategories();

        const validCategory = categories.find(
            item => String(item._id) === category
        );

        if (category && !validCategory) {
            throw new ValidationError("Invalid category");
        }


        // Validate subcategory
        if (subCategory) {

            const parent = categories.find(item =>
                item.subCategories.some(
                    sub => String(sub._id) === subCategory
                )
            );

            if (
                !parent ||
                (category && String(parent._id) !== category)
            ) {
                throw new ValidationError("Invalid subcategory");
            }
        }


        // Reuse existing product service
        const products = await UserproductService.getProducts(
            MAX_PRODUCTS,
            "",
            1,
            subCategory,
            category,
            brands,
            minPrice,
            maxPrice,
            sort
        );


        // Return publicly visible products
        return products
            .filter(product =>
                this.isPublicProduct(product, categories)
            )
            .map(product =>
                this.formatProduct(product)
            );
    }


    // Retrieve specific product details
    static async getProductDetails({ productId }) {

        if (
            typeof productId !== "string" ||
            !/^[a-f0-9]{24}$/i.test(productId)
        ) {
            throw new ValidationError("Invalid product ID");
        }

        const product =
            await UserproductService.getProductByid(productId);

        const categories = await this.getCategories();

        if (!this.isPublicProduct(product, categories)) {
            throw new NotFoundError("Product not found");
        }

        return this.formatProduct(product, true);
    }


    // Retrieve existing category tree
    static async getCategories() {

        const categories =
            await UserproductService.getCategoryTree();

        return categories.filter(category =>
            String(category._id) !==
            String(config.UncategorisedId)
        );
    }


    // Retrieve product reviews
    static async getProductReviews({ productId }) {

        // Verify product is publicly accessible
        await this.getProductDetails({ productId });

        const result = await UserproductService.getReviews(
            productId,
            {
                page: 1,
                limit: MAX_REVIEWS
            }
        );

        return {
            reviews: result.reviews.map(review => ({
                rating: review.rating,
                review: review.review?.slice(0, 300),
                createdAt: review.createdAt
            })),

            pagination: result.pagination
        };
    }


    // Ensure product is publicly accessible
    static isPublicProduct(product, categories) {

        if (!product || product.visible !== true) {
            return false;
        }

        const categoryId = String(
            product.category?._id || product.category
        );

        const subCategoryId = String(
            product.subCategory?._id || product.subCategory
        );

        const category = categories.find(
            item => String(item._id) === categoryId
        );

        if (!category) {
            return false;
        }

        return category.subCategories.some(
            item => String(item._id) === subCategoryId
        );
    }


    // Retrieve a valid product image
    static getProductImage(product) {

        const images = [
            ...(product.images || []),

            ...(product.variants || []).flatMap(
                variant => variant.images || []
            )
        ];

        return images.find(image => {

            if (typeof image !== "string") {
                return false;
            }

            try {

                const url = new URL(image);

                return url.protocol === "https:";

            } catch {

                return false;
            }

        }) || null;
    }


    // Format structured product card for frontend
    static formatProductCard(product) {

        const variants = product.variants || [];


        // Base product and variant purchase options
        const options = [
            {
                price: product.price,
                stock: product.stock
            },

            ...variants.map(variant => ({
                price: variant.price,
                stock: variant.stock
            }))
        ].filter(option =>
            Number.isFinite(option.price) &&
            option.price >= 0
        );


        // Find currently available purchase options
        const availableOptions = options.filter(
            option => option.stock > 0
        );


        // Prefer prices of available options
        const priceOptions =
            availableOptions.length > 0
                ? availableOptions
                : options;


        const prices = priceOptions.map(
            option => option.price
        );

        const minPrice =
            prices.length > 0
                ? Math.min(...prices)
                : product.price;

        const maxPrice =
            prices.length > 0
                ? Math.max(...prices)
                : product.price;


        return {

            productId: String(product._id),

            name: product.name,

            brand: product.brand,

            image: this.getProductImage(product),

            price: minPrice,

            minPrice,

            maxPrice,

            hasVariants: variants.length > 0,

            rating: product.numReviews > 0 ? product.rating : 0,

            reviewCount: product.numReviews || 0,

            available: availableOptions.length > 0,

            productUrl: `/product/${product._id}`
        };
    }


    // Format product information for AI
    static formatProduct(product, detailed = false) {

        return {

            productId: String(product._id),

            name: product.name,

            brand: product.brand,

            description: product.description?.slice(
                0,
                detailed ? 800 : 200
            ),

            category: product.category?.name,

            subCategory: product.subCategory?.name,

            price: product.price,

            stock: product.stock,

            available:
                product.stock > 0 ||
                (product.variants || []).some(
                    variant => variant.stock > 0
                ),

            color: product.color,

            sizes: product.size,

            rating: product.numReviews > 0 ? product.rating : 0,

            reviewCount: product.numReviews,

            variants: (product.variants || [])
                .slice(0, detailed ? 10 : 5)
                .map(variant => ({

                    variantId: String(variant._id),

                    color: variant.color,

                    sizes: variant.size,

                    price: variant.price,

                    stock: variant.stock
                })),

            totalVariants: product.variants?.length || 0,

            productUrl: `/product/${product._id}`,


            // Frontend data — removed before sending to Groq
            card: this.formatProductCard(product)
        };
    }


    // Retrieve fresh product cards for saved conversations
    static async getProductCardsByIds(productIds = []) {
        try {

            if (!Array.isArray(productIds)) {
                throw new ValidationError("Invalid product references");
            }


            // Remove duplicate and invalid product IDs
            const ids = [
                ...new Set(
                    productIds
                        .map(String)
                        .filter(id =>
                            /^[a-f0-9]{24}$/i.test(id)
                        )
                        .map(id => id.toLowerCase())
                )
            ];


            if (ids.length === 0) {
                return new Map();
            }


            // Retrieve current product and category data
            const [products, categories] = await Promise.all([

                Product.find({
                    _id: { $in: ids },
                    visible: true
                })
                    .select(
                        "name brand price stock images variants " +
                        "rating numReviews category subCategory visible"
                    )
                    .lean(),

                this.getCategories()

            ]);


            const cards = new Map();


            for (const product of await Review.withRatings(products)) {

                if (!this.isPublicProduct(product, categories)) {
                    continue;
                }

                const card = this.formatProductCard(product);

                cards.set(card.productId, card);
            }


            logger.info("AI product cards retrieved", {
                requested: ids.length,
                returned: cards.size
            });

            return cards;

        } catch (error) {

            logger.error("Failed to retrieve AI product cards", {
                error: error.message
            });

            throw error;
        }
    }

}

module.exports = ToolExecutor;
