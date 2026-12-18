const { once } = require("node:events");
const { Server } = require("socket.io");
const config = require("./config");
const logger = require("../utils/logger");
const socketAuth = require("../middilewares/socketAuth");
const chatSocket = require("../sockets/chatSocket");

const initializeSocket = (server) => {
    let draining = false;
    const pending = new Set();
    let activeAI = 0;
    async function track(work, ai = false) {
        if (ai) activeAI += 1;
        pending.add(work);
        try {
            return await work;
        } finally {
            pending.delete(work);
            if (ai) activeAI -= 1;
        }
    }

    const io = new Server(server, {
        allowRequest: (_request, done) => done(null, !draining),
        cors: {
            origin: config.CORS.ORIGIN,
            credentials: config.CORS.CREDENTIALS,
            methods: ["GET", "POST"]
        }
    });

    // Socket authentication
    io.use((socket, next) => {
        if (draining) return next(new Error("Service temporarily unavailable"));
        void track(socketAuth(socket, error => {
            next(error || (draining ? new Error("Service temporarily unavailable") : undefined));
        }));
    });

    // Socket connection
    io.on("connection", (socket) => {
        logger.info("Socket connected", {
            socketId: socket.id,
            userId: socket.userId,
            isAuthenticated: socket.isAuthenticated
        });

        if (socket.data.customerSessionRoom) socket.join(socket.data.customerSessionRoom);

        // Register chat events
        chatSocket(socket, { isDraining: () => draining, track: work => track(work, true) });

        // Handle disconnection
        socket.on("disconnect", (reason) => {
            if (draining) return;
            logger.info(`Socket disconnected: ${socket.id}`, {
                reason
            });
        });
    });

    io.drainForShutdown = async (report = () => {}) => {
        draining = true;
        const activeCount = activeAI;
        const activeAuthCount = pending.size - activeCount;
        report("info", "Socket.IO stopped accepting new connections.", { activeAuthCount });
        report("info", "AI message processing stopped accepting new requests.", { activeCount });
        if (activeCount) report("warn", "Waiting for active AI requests to complete.", { activeCount });
        await Promise.allSettled([...pending]);
        report("info", "All active AI requests completed.", { activeCount });
        // Close Engine.IO transports after buffered replies are written.
        try {
            const connections = Object.values(io.engine.clients);
            const results = await Promise.allSettled(connections.map(async connection => {
                const closed = once(connection, "close");
                connection.close();
                await closed;
            }));
            const failure = results.find(result => result.status === "rejected");
            if (failure) {
                report("error", "Failed to disconnect Socket.IO clients.", { clientCount: connections.length }, failure.reason);
                throw new Error("Socket.IO transport cleanup failed");
            }
            report("info", "All Socket.IO clients disconnected.", { clientCount: connections.length });
        } finally {
            try {
                io.engine.close();
                await io.of("/").adapter.close();
                report("info", "Socket.IO server closed successfully.");
            } catch (error) {
                report("error", "Failed to close Socket.IO server.", {}, error);
                throw error;
            }
        }
    };

    io.disconnectCustomerSession = token => {
        io.in(socketAuth.customerSessionRoom(token)).disconnectSockets(true);
    };

    return io;
};

module.exports = initializeSocket;
