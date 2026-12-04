
const tools = [

    // Browse products
    {
        type: "function",
        function: {
            name: "get_products",

            description:
                "Retrieve products available in Nexora. " +
                "Supports filtering by category, subcategory, " +
                "brand and price range.",

            parameters: {
                type: "object",

                properties: {
                    category: {
                        type: "string",
                        description: "Category ID obtained from get_categories"
                    },

                    subCategory: {
                        type: "string",
                        description: "Subcategory ID obtained from get_categories"
                    },

                    brands: {
                        type: "array",
                        items: {
                            type: "string"
                        },
                        description: "Preferred product brands"
                    },

                    minPrice: {
                        type: "number",
                        minimum: 0,
                        description: "Minimum product price in INR"
                    },

                    maxPrice: {
                        type: "number",
                        minimum: 0,
                        description: "Maximum product price in INR"
                    },

                    sort: {
                        type: "string",
                        enum: ["low", "high", "new"],
                        description: "Sort by price or newest products"
                    }
                },

                required: [],
                additionalProperties: false
            }
        }
    },


    // Get product details
    {
        type: "function",
        function: {
            name: "get_product_details",

            description:
                "Retrieve detailed information about a specific " +
                "Nexora product, including price, stock, variants, " +
                "available sizes, colors and rating.",

            parameters: {
                type: "object",

                properties: {
                    productId: {
                        type: "string",
                        description: "Actual product ID obtained from product results"
                    }
                },

                required: ["productId"],
                additionalProperties: false
            }
        }
    },


    // Get categories
    {
        type: "function",
        function: {
            name: "get_categories",

            description:
                "Retrieve available product categories and " +
                "subcategories from Nexora, including their IDs. " +
                "Use this before filtering products by category.",

            parameters: {
                type: "object",
                properties: {},
                required: [],
                additionalProperties: false
            }
        }
    },


    // Get product reviews
    {
        type: "function",
        function: {
            name: "get_product_reviews",

            description:
                "Retrieve customer reviews and ratings " +
                "for a specific Nexora product.",

            parameters: {
                type: "object",

                properties: {
                    productId: {
                        type: "string",
                        description: "Actual product ID"
                    }
                },

                required: ["productId"],
                additionalProperties: false
            }
        }
    }

];

module.exports = tools;
