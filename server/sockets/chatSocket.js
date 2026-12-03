const logger = require("../utils/logger");

const chatSocket = (socket) => {
    socket.on("send-message", (message) => {
        if (typeof message !== "string" || !message.trim()) {
            return;
        }

        logger.info("Chat message received", {
            socketId: socket.id,
            userId: socket.userId
        });

        const reply = `You said: ${message.trim()}`;

        console.log(reply)
        socket.emit("receive-message", reply);
    });
};

module.exports = chatSocket;