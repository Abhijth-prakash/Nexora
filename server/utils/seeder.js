const User = require("../models/User");
const logger = require("./logger");
const Admin = require('../models/Admin')
const config = require('../config/config');
const { Category } = require("../models/Category");
const { commonPatterns } = require("./validation");
const { ValidationError, ServiceUnavailableError } = require("./errors");

const seedAdmin = async () => {
  if (!config.admin.enabled) return;

  const { value: email, error } = commonPatterns.email.validate(config.admin.email);
  if (error) {
    throw new ValidationError("ENABLE_ADMIN_SEED requires a valid ADMIN_EMAIL");
  }
  const { password } = config.admin;
  if (commonPatterns.password.validate(password).error) {
    throw new ValidationError("ADMIN_PASSWORD must meet the administrator password policy");
  }

  const admin = new Admin({ name: "Admin", email, password });
  try {
    await admin.validate();
  } catch {
    throw new ValidationError("ADMIN_EMAIL and ADMIN_PASSWORD must satisfy the administrator schema");
  }

  try {
    // Ensure the unique email index exists even when automatic index creation is disabled.
    await Admin.collection.createIndex({ email: 1 }, { unique: true });
    if (await Admin.exists({ email })) return;
    try {
      await admin.save();
      logger.info("Administrator provisioned");
    } catch (error) {
      if (error.code !== 11000 || !error.keyPattern?.email || !await Admin.exists({ email })) throw error;
    }
  } catch {
    throw new ServiceUnavailableError("Administrator provisioning failed");
  }
};

const seedSampleUsers = async () => {
  try {
    if (process.env.NODE_ENV !== "development") {
      return;
    }

    const sampleUsers = [
      {
        name: "John Doe",
        email: "john@example.com",
        password: "password123",
        status: "active",
      },
      {
        name: "Jane Smith",
        email: "jane@example.com",
        password: "password123",
        status: "active",
      },
      {
        name: "Bob Johnson",
        email: "bob@example.com",
        password: "password123",
        status: "banned",
      },
    ];

    for (const userData of sampleUsers) {
      const existingUser = await User.findByEmail(userData.email);
      if (!existingUser) {
        const user = new User(userData);
        await user.save();
        logger.info("Sample user created");
      }
    }
  } catch {
    logger.error("Error seeding sample users");
  }
};

const seedUncategorised = async () => {
  try {
    const existingCategory = await Category.findOne({
      name: "Uncategorised"
    });

    if (!existingCategory) {
      const uncategorised = new Category({
        name: "Uncategorised",
        description: "This is for uncategorised products and subcategories",
        isVisible: false
      });

      await uncategorised.save();

      logger.info("Created category: Uncategorised");
    } else {
      logger.info("Uncategorised category already exists");
    }
  } catch (error) {
    logger.error("Error seeding Uncategorised category:", error);
  }
};

const runSeeders = async () => {
  try {
    await seedAdmin();
  } catch (error) {
    logger.error("Administrator provisioning failed", {
      reason: error instanceof ValidationError ? error.message : "Check database access and the admin email index",
    });
    throw error;
  }
  await seedSampleUsers();
  await seedUncategorised();
  logger.info("Database seeding completed");
};

module.exports = { runSeeders };
