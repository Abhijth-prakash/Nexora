import { io } from "socket.io-client";
import { BASE_URL } from "../config";

const socket = io(new URL(BASE_URL, window.location.origin).origin, {
    withCredentials: true,
    autoConnect: false
});

socket.on("connect", () => {
    console.log("Socket connected:", socket.id);
});

socket.on("connect_error", (error) => {
    console.error("Socket connection failed:", error.message);
});

socket.on("disconnect", (reason) => {
    console.log("Socket disconnected:", reason);
});

export default socket;