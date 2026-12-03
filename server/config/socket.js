const { Server } = require("socket.io");
const config = require("./config");
const logger = require("../utils/logger");
const socketAuth = require("../middilewares/socketAuth");
const chatSocket = require("../sockets/chatSocket");

const initializeSocket = (server) => {
    const io = new Server(server, {
        cors: {
            origin: config.CORS.ORIGIN,
            credentials: config.CORS.CREDENTIALS,
            methods: ["GET", "POST"]
        }
    });

    // Socket authentication
    io.use(socketAuth);

    // Socket connection
    io.on("connection", (socket) => {
        logger.info("Socket connected", {
            socketId: socket.id,
            userId: socket.userId,
            isAuthenticated: socket.isAuthenticated
        });

        // Register chat events
        chatSocket(socket);

        // Handle disconnection
        socket.on("disconnect", (reason) => {
            logger.info(`Socket disconnected: ${socket.id}`, {
                reason
            });
        });
    });

    return io;
};

module.exports = initializeSocket;