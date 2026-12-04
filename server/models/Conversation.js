
const mongoose = require("mongoose");

const conversationSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        title: {
            type: String,
            trim: true,
            maxlength: 100,
            default: "New conversation"
        }
    },
    {
        timestamps: true
    }
);

conversationSchema.index({
    userId: 1,
    updatedAt: -1
});

module.exports = mongoose.model(
    "Conversation",
    conversationSchema
);
