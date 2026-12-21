const { createHash } = require("node:crypto");
const cookie = require("cookie");
const { verifyUserToken } = require("../utils/jwt");
const { customerSession } = require("./auth");
const { ErrorUtils } = require("../utils/errors");
const logger = require("../utils/logger");

const customerSessionRoom = token => `customer-session:${createHash("sha256").update(token).digest("hex")}`;

const socketAuth = async (socket, next) => {
    try {
        const cookies = cookie.parse(
            socket.handshake.headers.cookie || ""
        );

        const token = cookies.userToken;

        // Guest user
        if (!token || socket.handshake.auth?.guest === true) {
            socket.userId = null;
            socket.userName = null;
            socket.isAuthenticated = false;

            return next();
        }

        // Verify JWT
        const decoded = verifyUserToken(token);

        const user = await customerSession(decoded);
        socket.use(async (_packet, proceed) => {
            try {
                await customerSession(decoded);
                proceed();
            } catch {
                socket.disconnect(true);
            }
        });

        // Attach user details to socket
        socket.userId = user._id.toString();
        socket.userName = user.name;
        socket.isAuthenticated = true;
        socket.nexusCancellationEpoch = user.nexusCancellationEpoch ?? null;
        socket.userTokenExpiresAt = typeof decoded.exp === "number" ? decoded.exp * 1000 : null;

        socket.data.customerSessionRoom = customerSessionRoom(token);
        next();

    } catch (error) {
        ErrorUtils.logError(error, logger, { event: "socket-auth", socketId: socket.id });

        next(new Error("Socket authentication failed"));
    }
};

module.exports = socketAuth;
module.exports.customerSessionRoom = customerSessionRoom;