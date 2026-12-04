
const logger = require("../utils/logger");
const chatRateLimiter = require("../middilewares/chatRateLimiter");
const { generateResponse } = require("../services/aiService");
const ConversationService = require("../services/conversationService");

const MAX_HISTORY = 10;

const chatSocket = (socket) => {

    let isProcessing = false;
    let conversationHistory = [];

    socket.on("send-message", async (payload) => {

        // Validate payload
        if (!payload || typeof payload !== "object") {
            return;
        }

        const {
            message,
            conversationId = null
        } = payload;

        // Validate message
        if (typeof message !== "string" || !message.trim()) {
            return;
        }

        const trimmedMessage = message.trim();

        // Validate message length
        if (trimmedMessage.length > 2000) {

            socket.emit(
                "chat-error",
                "Your message exceeds the maximum character limit."
            );

            return;
        }

        // Prevent simultaneous requests
        if (isProcessing) {

            socket.emit(
                "chat-error",
                "Please wait for my previous response."
            );

            return;
        }

        // Rate limiting
        if (!chatRateLimiter(socket)) {

            logger.warn("Chat rate limit exceeded", {
                socketId: socket.id,
                userId: socket.userId
            });

            socket.emit(
                "chat-error",
                "Too many messages. Please try again shortly."
            );

            return;
        }

        isProcessing = true;

        try {

            socket.emit("ai-typing", true);

            let activeConversationId = null;
            let history = [];

            // Authenticated user
            if (socket.isAuthenticated && socket.userId) {

                // Existing conversation
                if (conversationId !== null) {

                    const conversation =
                        await ConversationService.getConversation(
                            conversationId,
                            socket.userId
                        );

                    activeConversationId =
                        conversation._id.toString();

                } else {

                    // Create new conversation
                    const conversation =
                        await ConversationService.createConversation(
                            socket.userId,
                            trimmedMessage
                        );

                    activeConversationId =
                        conversation._id.toString();

                    // Notify frontend about new conversation
                    socket.emit(
                        "conversation-created",
                        conversation
                    );
                }

                // Fetch previous messages before saving new message
                history =
                    await ConversationService.getRecentHistory(
                        activeConversationId,
                        socket.userId
                    );

                // Save user message
                await ConversationService.saveMessage(
                    activeConversationId,
                    socket.userId,
                    "user",
                    trimmedMessage
                );

            } else {

                // Guest conversation history
                history = conversationHistory;
            }

            logger.info("Processing AI message", {
                socketId: socket.id,
                userId: socket.userId,
                isAuthenticated: socket.isAuthenticated,
                conversationId: activeConversationId,
                historyCount: history.length
            });

            // Generate AI response
            const reply = await generateResponse(
                trimmedMessage,
                socket.userName,
                history
            );

            // Save authenticated user's AI response
            if (socket.isAuthenticated && socket.userId) {

                await ConversationService.saveMessage(
                    activeConversationId,
                    socket.userId,
                    "assistant",
                    reply
                );

            } else {

                // Save guest messages temporarily
                conversationHistory.push(
                    {
                        role: "user",
                        content: trimmedMessage
                    },
                    {
                        role: "assistant",
                        content: reply
                    }
                );

                conversationHistory =
                    conversationHistory.slice(-MAX_HISTORY);
            }

            // Send response to frontend
            socket.emit("receive-message", {
                content: reply,
                conversationId: activeConversationId
            });

        } catch (error) {

            logger.error("Nexus AI response failed", {
                socketId: socket.id,
                userId: socket.userId,
                error: error.message
            });

            socket.emit(
                "chat-error",
                "Unable to process your message. Please try again."
            );

        } finally {

            isProcessing = false;

            socket.emit("ai-typing", false);
        }
    });


    // Clear temporary conversation memory
    socket.on("clear-conversation", () => {

        if (isProcessing) {
            return;
        }

        conversationHistory = [];

        logger.info("AI conversation cleared", {
            socketId: socket.id,
            userId: socket.userId
        });

        socket.emit("conversation-cleared");
    });


    // Clear guest memory on disconnect
    socket.on("disconnect", () => {

        conversationHistory = [];

    });

};

module.exports = chatSocket;
