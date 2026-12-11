const { ErrorUtils } = require("../utils/errors");
const BaseController = require("../controllers/baseController");
const { chatPayload } = require("../utils/requestValidation");

const logger = require("../utils/logger");
const chatRateLimiter = require("../middilewares/chatRateLimiter");
const { generateResponse } = require("../services/aiService");
const ConversationService = require("../services/conversationService");

const MAX_HISTORY = 10;

const chatSocket = (socket) => {

    let isProcessing = false;
    let conversationHistory = [];

    socket.on("send-message", async (payload) => {

        let data;
        try {
            data = BaseController.validateRequest(chatPayload, payload);
        } catch (error) {
            socket.emit("chat-error", error.details?.[0]?.message || "Invalid message.");
            return;
        }
        const { message: trimmedMessage, conversationId } = data;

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


            // Validate authenticated socket identity
            const authenticated =
                socket.isAuthenticated === true &&
                typeof socket.userId === "string" &&
                /^[a-f0-9]{24}$/i.test(socket.userId);


            // Trusted account execution context
            const executionContext = {

                isAuthenticated: authenticated,

                userId: authenticated
                    ? socket.userId
                    : null
            };


            // Authenticated customer
            if (authenticated) {

                // Existing conversation
                if (conversationId !== null) {

                    const conversation =
                        await ConversationService.getConversation(
                            conversationId,
                            executionContext.userId
                        );

                    activeConversationId =
                        conversation._id.toString();

                } else {

                    // Create new conversation
                    const conversation =
                        await ConversationService.createConversation(
                            executionContext.userId,
                            trimmedMessage
                        );

                    activeConversationId =
                        conversation._id.toString();

                    socket.emit(
                        "conversation-created",
                        conversation
                    );
                }


                // Fetch previous conversation history
                history =
                    await ConversationService.getRecentHistory(
                        activeConversationId,
                        executionContext.userId
                    );


                // Save user message
                await ConversationService.saveMessage(
                    activeConversationId,
                    executionContext.userId,
                    "user",
                    trimmedMessage
                );

            } else {

                // Guest conversation history
                history = conversationHistory;
            }


            logger.info("Processing AI message", {
                socketId: socket.id,
                userId: executionContext.userId,
                isAuthenticated: authenticated,
                conversationId: activeConversationId,
                historyCount: history.length
            });


            // Generate AI response with authenticated context
            const { content, products = [] } =
                await generateResponse(
                    trimmedMessage,

                    authenticated
                        ? socket.userName
                        : null,

                    history,

                    executionContext
                );


            // Save authenticated customer's AI response
            if (authenticated) {

                await ConversationService.saveMessage(
                    activeConversationId,
                    executionContext.userId,
                    "assistant",
                    content,
                    products.map(product => product.productId)
                );

            } else {

                // Store guest conversation temporarily
                conversationHistory.push(
                    {
                        role: "user",
                        content: trimmedMessage
                    },
                    {
                        role: "assistant",
                        content
                    }
                );

                conversationHistory =
                    conversationHistory.slice(-MAX_HISTORY);
            }


            // Send AI response and product cards
            socket.emit("receive-message", {

                content,

                conversationId: activeConversationId,

                products
            });

        } catch (error) {

            ErrorUtils.logError(error, logger, {
                event: "send-message",
                socketId: socket.id,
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
