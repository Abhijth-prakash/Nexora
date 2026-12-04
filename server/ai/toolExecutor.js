
const mongoose = require("mongoose");
const UserproductService = require("../services/UserproductService");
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

        // Validate arguments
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

        if (
            !Number.isFinite(minPrice) ||
            !Number.isFinite(maxPrice) ||
            minPrice < 0 ||
            maxPrice < 0 ||
            (maxPrice > 0 && maxPrice < minPrice)
        ) {
            throw new ValidationError("Invalid price range");
        }

        if (!["low", "high", "new"].includes(sort)) {
            throw new ValidationError("Invalid sort option");
        }

        // Validate public categories
        const categories = await this.getCategories();

        const validCategory = categories.find(
            item => String(item._id) === category
        );

        if (category && !validCategory) {
            throw new ValidationError("Invalid category");
        }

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

        // Ensure categories and products are publicly visible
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
            !mongoose.isValidObjectId(productId)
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


    // Optimize product data for AI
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

            rating: product.rating,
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

            productUrl: `/product/${product._id}`
        };
    }

}

module.exports = ToolExecutor;
