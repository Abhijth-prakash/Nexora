const schemas = require("../../utils/requestValidation");
const { Idvalidation } = require("../../utils/validation");

const ConversationService = require("../../services/conversationService");
const BaseController = require("../baseController");

class ConversationController extends BaseController {

    // Create conversation
    static createConversation = BaseController.asyncHandler(
        async (req, res) => {

            const userId = req.userId;
            const { firstMessage = "" } = BaseController.validateRequest(schemas.createConversation, req.body);

            const conversation =
                await ConversationService.createConversation(
                    userId,
                    firstMessage
                );

            BaseController.logAction(
                `Conversation created for user ${userId}`
            );

            return this.sendSuccessResponse(
                res,
                "Conversation created successfully",
                conversation,
                201
            );
        }
    );


    // Get all conversations
    static getConversations = BaseController.asyncHandler(
        async (req, res) => {

            const userId = req.userId;

            const conversations =
                await ConversationService.getConversations(
                    userId
                );

            BaseController.logAction(
                `Conversations fetched for user ${userId}`
            );

            return this.sendSuccessResponse(
                res,
                "Conversations fetched successfully",
                conversations,
                200
            );
        }
    );


    // Get single conversation
    static getConversation = BaseController.asyncHandler(
        async (req, res) => {

            const userId = req.userId;
            const id = BaseController.validateRequest(Idvalidation, req.params.id);

            const conversation =
                await ConversationService.getConversation(
                    id,
                    userId
                );

            return this.sendSuccessResponse(
                res,
                "Conversation fetched successfully",
                conversation,
                200
            );
        }
    );


    // Get conversation messages
    static getMessages = BaseController.asyncHandler(
        async (req, res) => {

            const userId = req.userId;
            const id = BaseController.validateRequest(Idvalidation, req.params.id);

            const messages =
                await ConversationService.getMessages(
                    id,
                    userId
                );

            return this.sendSuccessResponse(
                res,
                "Messages fetched successfully",
                messages,
                200
            );
        }
    );


    // Rename conversation
    static renameConversation = BaseController.asyncHandler(
        async (req, res) => {

            const userId = req.userId;
            const id = BaseController.validateRequest(Idvalidation, req.params.id);
            const { title } = BaseController.validateRequest(schemas.renameConversation, req.body);

            const conversation =
                await ConversationService.renameConversation(
                    id,
                    userId,
                    title
                );

            BaseController.logAction(
                `Conversation renamed by user ${userId}`
            );

            return this.sendSuccessResponse(
                res,
                "Conversation renamed successfully",
                conversation,
                200
            );
        }
    );


    // Delete conversation
    static deleteConversation = BaseController.asyncHandler(
        async (req, res) => {

            const userId = req.userId;
            const id = BaseController.validateRequest(Idvalidation, req.params.id);

            await ConversationService.deleteConversation(
                id,
                userId
            );

            BaseController.logAction(
                `Conversation deleted by user ${userId}`
            );

            return this.sendSuccessResponse(
                res,
                "Conversation deleted successfully",
                null,
                200
            );
        }
    );

}

module.exports = ConversationController;
