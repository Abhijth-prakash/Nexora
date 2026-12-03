const rateLimits = new Map();

const WINDOW_MS = 60 * 1000;

const chatRateLimiter = (socket) => {
    const key = socket.isAuthenticated
        ? `user:${socket.userId}`
        : `guest:${socket.handshake.address}`;

    const limit = socket.isAuthenticated ? 10 : 5;

    const now = Date.now();

    let record = rateLimits.get(key);

    if (!record || now >= record.resetAt) {
        record = {
            count: 0,
            resetAt: now + WINDOW_MS
        };

        rateLimits.set(key, record);
    }

    if (record.count >= limit) {
        return false;
    }

    record.count += 1;

    return true;
};

// Remove expired records
const cleanup = setInterval(() => {
    const now = Date.now();

    for (const [key, record] of rateLimits) {
        if (now >= record.resetAt) {
            rateLimits.delete(key);
        }
    }
}, WINDOW_MS);

cleanup.unref();

module.exports = chatRateLimiter;