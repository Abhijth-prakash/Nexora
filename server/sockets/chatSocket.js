const logger = require("../utils/logger");
const chatRateLimiter = require("../middilewares/chatRateLimiter");
const { generateResponse } = require("../services/aiService");

const chatSocket = (socket) => {

    let isProcessing = false;

    socket.on("send-message", async (message) => {

        // Validate message
        if (typeof message !== "string" || !message.trim()) {
            return;
        }

        const trimmedMessage = message.trim();

        // Validate message length
        if (trimmedMessage.length > 2000) {
            socket.emit(
                "receive-message",
                "Your message exceeds the maximum character limit."
            );

            return;
        }

        // Prevent simultaneous requests from the same socket
        if (isProcessing) {
            socket.emit(
                "receive-message",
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
                "receive-message",
                "Too many messages. Please try again shortly."
            );

            return;
        }

        isProcessing = true;

        try {

            logger.info("Processing AI message", {
                socketId: socket.id,
                userId: socket.userId,
                isAuthenticated: socket.isAuthenticated
            });

            // Generate personalized AI response
            const reply = await generateResponse(
                trimmedMessage,
                socket.userName
            );

            // Send AI response to frontend
            socket.emit("receive-message", reply);

        } catch (error) {

            logger.error("Nexus AI response failed", {
                socketId: socket.id,
                userId: socket.userId,
                error: error.message
            });

            socket.emit(
                "receive-message",
                "Sorry, something went wrong. Please try again."
            );

        } finally {

            isProcessing = false;

        }
    });
};

module.exports = chatSocket;