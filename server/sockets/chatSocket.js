const logger = require("../utils/logger");
const chatRateLimiter = require("../middilewares/chatRateLimiter");

const chatSocket = (socket) => {
    socket.on("send-message", (message) => {
        if (typeof message !== "string" || !message.trim()) {
            return;
        }

        const trimmedMessage = message.trim();

        if (trimmedMessage.length > 2000) {
            socket.emit(
                "receive-message",
                "Your message exceeds the maximum character limit."
            );

            return;
        }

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

        logger.info("Chat message received", {
            socketId: socket.id,
            userId: socket.userId
        });

        const reply = `You said: ${trimmedMessage}`;

        socket.emit("receive-message", reply);
    });
};

module.exports = chatSocket;