
const express = require("express");
const router = express.Router();

const { authenticate } = require("../../middilewares/auth");
const ConversationController = require("../../controllers/users/conversationController");

router.use("/conversations", authenticate);

// Create conversation
router.post("/conversations", ConversationController.createConversation);

// Get all conversations
router.get("/conversations", ConversationController.getConversations);

// Get single conversation
router.get("/conversations/:id", ConversationController.getConversation);

// Get conversation messages
router.get("/conversations/:id/messages", ConversationController.getMessages);

// Rename conversation
router.patch("/conversations/:id", ConversationController.renameConversation);

// Delete conversation
router.delete("/conversations/:id", ConversationController.deleteConversation);

module.exports = router;
