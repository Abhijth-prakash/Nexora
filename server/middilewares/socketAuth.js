const cookie = require("cookie");
const { verifyUserToken } = require("../utils/jwt");

const socketAuth = (socket, next) => {
    try {
        const cookies = cookie.parse(
            socket.handshake.headers.cookie || ""
        );

        const token = cookies.userToken;

        if (!token) {
            socket.userId = null;
            socket.isAuthenticated = false;

            return next();
        }

        const decoded = verifyUserToken(token);

        socket.userId = decoded.id;
        socket.isAuthenticated = true;

        next();

    } catch (error) {
        next(new Error("Invalid or expired token"));
    }
};

module.exports = socketAuth;