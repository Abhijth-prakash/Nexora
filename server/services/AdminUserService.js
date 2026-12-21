const escapeRegex = require("../utils/escapeRegex");
const Admin = require("../models/Admin");
const Users = require('../models/User')
const logger = require("../utils/logger");
const {
  ConflictError,
  AuthenticationError,
  NotFoundError,
  AuthorizationError,
  ValidationError,
  OTPError,
} = require("../utils/errors");



class AdminUserService {


//get all users
static async getUsers(id, page, search,filter) {
  try {
    const admin = await Admin.findById(id)

    if (!admin) {
      throw new AuthenticationError("Authorization required")
    }

    const limit = 8
    const currentPage = Number(page) || 1
    const skip = (currentPage - 1) * limit


    const query = {}

if (search) {
  query.$or = [
    { name: { $regex: escapeRegex(search), $options: "i" } },
    { email: { $regex: escapeRegex(search), $options: "i" } }
  ]
}

if (filter) {
  if (filter === "verified") {
    query.verified = true
  } else if (filter === "active") {
    query.banned = false
  } else if (filter === "banned") {
    query.banned = true
  }
}
    

    const totalUsers = await Users.countDocuments(query)
    const totalPages = Math.ceil(totalUsers / limit)

    const users = await Users
      .find(query)
      .select("name email verified banned createdAt updatedAt")
      .sort({ _id: 1 })
      .skip(skip)
      .limit(limit)

    logger.info("Fetched users successfully")

    return {
      totalUsers,
      currentPage,
      totalPages,
      users
    }

  } catch (error) {
    logger.error("Failed to fetch users", error)
    throw error
  }
}


//block users


static async blockUser(id, userId) {
  try {
    const admin = await Admin.findById(id)

    if (!admin) {
      throw new AuthenticationError("Authorization required")
    }

    const user = await Users.findById(userId)

    if (!user) {
      throw new NotFoundError("User not found")
    }

    if (user.banned) {
      return true
    }

    await Users.updateOne({ _id: userId, banned: { $ne: true } }, {
      $inc: { tokenVersion: 1 },
      $set: { banned: true, nexusCancellationEpoch: require("node:crypto").randomUUID() },
      $unset: { pendingEmail: 1, googleReauth: 1, resetToken: 1, resetTokenExpiry: 1 },
    })

    logger.info(`Blocked user ${user.name} by admin ${admin.email}`)

    return {email:admin.email,userName:user.name}

  } catch (error) {
    logger.error("Failed to block user", error)
    throw error
  }
}



//unblock user
static async unblockUser(id, userId) {
  try {
    const admin = await Admin.findById(id)

    if (!admin) {
      throw new AuthenticationError("Authorization required")
    }

    const user = await Users.findById(userId)

    if (!user) {
      throw new NotFoundError("User not found")
    }

    if (!user.banned) {
      return true
    }

    user.banned = false
    await user.save()

    logger.info(`unBlocked user ${user.name} by admin ${admin.email}`)

    return {email:admin.email,userName:user.name}

  } catch (error) {
    logger.error("Failed to unblock user", error)
    throw error
  }
}

}

module.exports = AdminUserService