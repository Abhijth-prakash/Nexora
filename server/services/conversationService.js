
const mongoose = require("mongoose");
const Conversation = require("../models/Conversation");
const Message = require("../models/Message");
const logger = require("../utils/logger");
const ToolExecutor = require("../ai/toolExecutor");

const {
    NotFoundError,
    ValidationError,
    AuthenticationError
} = require("../utils/errors");

const MAX_HISTORY = 10;

class ConversationService {

    // Validate authenticated user
    static validateUser(userId) {

        if (!userId || !mongoose.isValidObjectId(userId)) {
            throw new AuthenticationError("Authentication required");
        }
    }


    // Validate conversation ownership
    static async validateOwnership(conversationId, userId) {

        this.validateUser(userId);

        if (!mongoose.isValidObjectId(conversationId)) {
            throw new ValidationError("Invalid conversation ID");
        }

        const conversation = await Conversation.findOne({
            _id: conversationId,
            userId
        });

        if (!conversation) {
            throw new NotFoundError("Conversation not found");
        }

        return conversation;
    }


    // Create conversation
    static async createConversation(userId, firstMessage = "") {
        try {

            this.validateUser(userId);

            if (typeof firstMessage !== "string") {
                throw new ValidationError("Invalid message");
            }

            const title =
                firstMessage.trim().slice(0, 50) ||
                "New conversation";

            const conversation = await Conversation.create({
                userId,
                title
            });

            logger.info(`Conversation created for user: ${userId}`);

            return conversation;

        } catch (error) {

            logger.error("Failed to create conversation", error);
            throw error;
        }
    }


    // Get all conversations
    static async getConversations(userId) {
        try {

            this.validateUser(userId);

            const conversations = await Conversation.find({
                userId
            })
                .sort({ updatedAt: -1 })
                .lean();

            logger.info(`Conversations fetched for user: ${userId}`);

            return conversations;

        } catch (error) {

            logger.error("Failed to fetch conversations", error);
            throw error;
        }
    }


    // Get single conversation
    static async getConversation(conversationId, userId) {
        try {

            return await this.validateOwnership(
                conversationId,
                userId
            );

        } catch (error) {

            logger.error("Failed to fetch conversation", error);
            throw error;
        }
    }


    // Save message with optional product references
    static async saveMessage(
        conversationId,
        userId,
        role,
        content,
        productIds = []
    ) {
        try {

            await this.validateOwnership(conversationId, userId);

            if (!["user", "assistant"].includes(role)) {
                throw new ValidationError("Invalid message role");
            }

            if (typeof content !== "string" || !content.trim()) {
                throw new ValidationError("Message content is required");
            }

            // Validate product references
            if (
                !Array.isArray(productIds) ||
                productIds.length > 5 ||
                productIds.some(id =>
                    typeof id !== "string" ||
                    !/^[a-f0-9]{24}$/i.test(id)
                )
            ) {
                throw new ValidationError("Invalid product references");
            }

            const message = await Message.create({
                conversationId,
                role,
                content: content.trim(),

                productIds:
                    role === "assistant"
                        ? [...new Set(productIds)]
                        : []
            });

            await Conversation.updateOne(
                {
                    _id: conversationId,
                    userId
                },
                {
                    $set: {
                        updatedAt: new Date()
                    }
                }
            );

            logger.info(`Message saved in conversation: ${conversationId}`);

            return message;

        } catch (error) {

            logger.error("Failed to save message", error);
            throw error;
        }
    }


    // Get complete conversation messages with fresh product cards
    static async getMessages(conversationId, userId) {
        try {

            await this.validateOwnership(conversationId, userId);

            const messages = await Message.find({
                conversationId
            })
                .sort({ createdAt: 1, _id: 1 })
                .lean();


            // Collect unique product IDs from assistant messages
            const ids = [
                ...new Set(
                    messages.flatMap(item =>
                        item.role === "assistant"
                            ? (item.productIds || []).map(String)
                            : []
                    )
                )
            ];


            // Retrieve current product information
            let cards = new Map();

            try {

                cards = await ToolExecutor.getProductCardsByIds(ids);

            } catch (error) {

                // Preserve conversation even if product retrieval fails
                logger.warn("Unable to refresh saved AI product cards", {
                    error: error.message
                });
            }


            // Attach product cards to respective messages
            return messages.map(item => {

                const {
                    productIds,
                    ...message
                } = item;

                return {
                    ...message,

                    products:
                        item.role === "assistant"
                            ? (productIds || [])
                                .map(id => cards.get(String(id)))
                                .filter(Boolean)
                            : []
                };
            });

        } catch (error) {

            logger.error("Failed to fetch messages", error);
            throw error;
        }
    }


    // Get recent conversation history for AI
    static async getRecentHistory(conversationId, userId) {
        try {

            await this.validateOwnership(conversationId, userId);

            const messages = await Message.find({
                conversationId
            })
                .sort({ createdAt: -1, _id: -1 })
                .limit(MAX_HISTORY)
                .select("role content -_id")
                .lean();

            return messages.reverse();

        } catch (error) {

            logger.error("Failed to fetch conversation history", error);
            throw error;
        }
    }


    // Rename conversation
    static async renameConversation(conversationId, userId, title) {
        try {

            if (typeof title !== "string" || !title.trim()) {
                throw new ValidationError(
                    "Conversation title is required"
                );
            }

            const conversation = await this.validateOwnership(
                conversationId,
                userId
            );

            conversation.title = title.trim().slice(0, 100);

            await conversation.save();

            logger.info(`Conversation renamed: ${conversationId}`);

            return conversation;

        } catch (error) {

            logger.error("Failed to rename conversation", error);
            throw error;
        }
    }


    // Delete conversation
    static async deleteConversation(conversationId, userId) {
        try {

            await this.validateOwnership(conversationId, userId);

            await Message.deleteMany({
                conversationId
            });

            await Conversation.deleteOne({
                _id: conversationId,
                userId
            });

            logger.info(`Conversation deleted: ${conversationId}`);

            return true;

        } catch (error) {

            logger.error("Failed to delete conversation", error);
            throw error;
        }
    }

}

module.exports = ConversationService;
