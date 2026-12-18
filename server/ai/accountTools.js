
const accountTools = [

    // Retrieve customer's orders
    {
        type: "function",

        function: {
            name: "get_my_orders",

            description:
                "Retrieve the authenticated customer's recent " +
                "orders, purchased products, order amounts, " +
                "payment status and delivery status.",

            parameters: {
                type: "object",

                properties: {
                    page: {
                        type: "integer",
                        minimum: 1,
                        description: "Order history page number"
                    }
                },

                required: [],
                additionalProperties: false
            }
        }
    },


    // Retrieve customer's cart
    {
        type: "function",

        function: {
            name: "get_my_cart",

            description:
                "Retrieve the authenticated customer's shopping " +
                "cart, product names, quantities, prices, " +
                "availability, subtotal, and any server-validated cart coupon and discounted amount before delivery.",

            parameters: {
                type: "object",

                properties: {},

                required: [],
                additionalProperties: false
            }
        }
    },


    // Retrieve wallet balance
    {
        type: "function",

        function: {
            name: "get_wallet_balance",

            description:
                "Retrieve the authenticated customer's current " +
                "Nexora wallet balance in INR.",

            parameters: {
                type: "object",

                properties: {},

                required: [],
                additionalProperties: false
            }
        }
    },


    // Retrieve wallet transaction history
    {
        type: "function",

        function: {
            name: "get_wallet_transactions",

            description:
                "Retrieve the authenticated customer's recent " +
                "wallet transactions, including credits, " +
                "debits, refunds and order payments.",

            parameters: {
                type: "object",

                properties: {

                    page: {
                        type: "integer",
                        minimum: 1
                    },

                    limit: {
                        type: "integer",
                        minimum: 1,
                        maximum: 10
                    }
                },

                required: [],
                additionalProperties: false
            }
        }
    }

];

module.exports = [...accountTools, ...require("./orderTools")];
