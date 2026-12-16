const cookie = require("cookie");
const { verifyUserToken } = require("../utils/jwt");
const User = require("../models/User");
const { ErrorUtils } = require("../utils/errors");
const logger = require("../utils/logger");

const socketAuth = async (socket, next) => {
    try {
        const cookies = cookie.parse(
            socket.handshake.headers.cookie || ""
        );

        const token = cookies.userToken;

        // Guest user
        if (!token) {
            socket.userId = null;
            socket.userName = null;
            socket.isAuthenticated = false;

            return next();
        }

        // Verify JWT
        const decoded = verifyUserToken(token);

        // Fetch user details
        const user = await User.findById(decoded.id)
            .select("name banned +nexusCancellationEpoch")
            .lean();

        if (!user || user.banned) {
            return next(new Error("Unauthorized user"));
        }

        // Attach user details to socket
        socket.userId = user._id.toString();
        socket.userName = user.name;
        socket.isAuthenticated = true;
        socket.nexusCancellationEpoch = user.nexusCancellationEpoch ?? null;
        socket.userTokenExpiresAt = typeof decoded.exp === "number" ? decoded.exp * 1000 : null;

        next();

    } catch (error) {
        ErrorUtils.logError(error, logger, { event: "socket-auth", socketId: socket.id });

        next(new Error("Socket authentication failed"));
    }
};

module.exports = socketAuth;