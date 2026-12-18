const { ErrorUtils } = require("../utils/errors");
const BaseController = require("../controllers/baseController");
const { chatPayload } = require("../utils/requestValidation");

const logger = require("../utils/logger");
const chatRateLimiter = require("../middilewares/chatRateLimiter");
const { generateResponse } = require("../services/aiService");
const { handleDecision, requestConfirmation } = require("../ai/orderCancellationFlow");
const ConversationService = require("../services/conversationService");

const MAX_HISTORY = 10;

const chatSocket = (socket, { isDraining = () => false, track = work => work } = {}) => {

    let isProcessing = false;
    let conversationHistory = [];
    let presentedActionId;

    async function processMessage(payload) {

        let data;
        try {
            data = BaseController.validateRequest(chatPayload, payload);
        } catch (error) {
            socket.emit("chat-error", error.details?.[0]?.message || "Invalid message.");
            return;
        }
        const { message: trimmedMessage, conversationId, cartCouponId } = data;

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


            executionContext.conversationId = activeConversationId;
            executionContext.cartCouponId = authenticated ? cartCouponId : undefined;
            executionContext.epoch = socket.nexusCancellationEpoch ?? null;
            executionContext.userTokenExpiresAt = socket.userTokenExpiresAt;

            const decision = await handleDecision(trimmedMessage, executionContext, presentedActionId);
            presentedActionId = undefined;
            let reply = decision;
            if (!reply) {
                const proposals = new Map();
                const selectable = new Set();
                const references = new Set(trimmedMessage.toUpperCase().match(/#[A-F0-9]{8}\b/g) ?? []);
                const newest = /\b(?:latest|last|most recent)\b|(?:അവസാന|ഏറ്റവും പുതിയ)/iu.test(trimmedMessage);
                let needsChoice = false;
                executionContext.recordOrderLookup = (orders, total, page) => {
                    for (const order of orders) {
                        if (total === 1 || references.has(order.reference)) selectable.add(order.orderId);
                    }
                    const first = orders[0];
                    if (page === 1 && newest && first) selectable.add(first.orderId);
                };
                executionContext.proposeCancellation = proposal => {
                    if (selectable.has(proposal.orderId)) proposals.set(proposal.orderId, proposal);
                    else needsChoice = true;
                };
                reply = await generateResponse(trimmedMessage, authenticated ? socket.userName : null, history, executionContext);
                if (needsChoice) {
                    reply = { content: "Please specify the exact order reference you want to cancel. No order was cancelled." };
                } else if (proposals.size) {
                    reply = await requestConfirmation([...proposals.values()], executionContext) ?? reply;
                }
            }
            const { content, products = [], actionId, orderCancelled } = reply;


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


            // Track the exact confirmation prompt emitted on this socket.
            presentedActionId = actionId;
            socket.emit("receive-message", {

                content,

                conversationId: activeConversationId,

                products,
                ...(orderCancelled && { orderCancelled: true })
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
    }

    socket.on("send-message", payload => {
        if (isDraining()) {
            socket.emit("chat-error", "Service temporarily unavailable.");
            return;
        }
        if (socket.isAuthenticated && socket.userTokenExpiresAt != null &&
            socket.userTokenExpiresAt <= Date.now()) {
            socket.disconnect(true);
            return;
        }
        return track(processMessage(payload));
    });

    // Clear temporary conversation memory
    socket.on("clear-conversation", () => {

        if (isDraining() || isProcessing) {
            return;
        }

        conversationHistory = [];
        presentedActionId = undefined;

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
