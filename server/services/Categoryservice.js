const { invalidateAllProducts, invalidateProducts } = require("../src/redis");
const escapeRegex = require("../utils/escapeRegex");
const Product = require("../models/Product");
const {Category,Subcategory} = require('../models/Category')
const logger = require("../utils/logger");
const {
  ConflictError,
  AuthenticationError,
  NotFoundError,
  AuthorizationError,
  ValidationError,
  OTPError,
} = require("../utils/errors");
const config = require('../config/config');
const { uploadFile, destroyFile } = require('../config/cloudinary') 


async function countProducts(categories, subcategories) {
    const categoryIds = categories.map(category => category._id);
    const categoryCounts = new Map(categoryIds.map(id => [String(id), 0]));
    if (!categoryIds.length) return { categoryCounts, subcategoryCounts: new Map() };

    const children = subcategories ?? await Subcategory.find({ category: { $in: categoryIds } })
        .select("_id").lean();
    const childIds = children.map(child => child._id);
    const subcategoryCounts = new Map(childIds.map(id => [String(id), 0]));

    const groups = await Product.aggregate([
        { $match: { $or: [{ category: { $in: categoryIds } }, { subCategory: { $in: childIds } }] } },
        { $group: { _id: { category: "$category", subcategory: "$subCategory" }, count: { $sum: 1 } } },
        { $lookup: {
            from: Subcategory.collection.name,
            localField: "_id.subcategory",
            foreignField: "_id",
            pipeline: [{ $project: { category: 1 } }],
            as: "subcategory",
        } },
    ]);

    let inconsistentProducts = 0;
    for (const { _id, count, subcategory } of groups) {
        const direct = String(_id.category ?? "");
        const parent = String(subcategory[0]?.category ?? "");
        const child = String(_id.subcategory ?? "");

        // A product reached through both references belongs in the category total once.
        for (const categoryId of new Set([direct, parent])) {
            if (categoryCounts.has(categoryId)) {
                categoryCounts.set(categoryId, categoryCounts.get(categoryId) + count);
            }
        }
        if (subcategoryCounts.has(child)) {
            subcategoryCounts.set(child, subcategoryCounts.get(child) + count);
        }
        if (!direct || !parent || direct !== parent) inconsistentProducts += count;
    }
    if (inconsistentProducts) {
        logger.warn("Catalog products have inconsistent category references", { productCount: inconsistentProducts });
    }
    return { categoryCounts, subcategoryCounts };
}

const withProductCount = (document, counts) => ({
    ...document,
    productCount: counts.get(String(document._id)) ?? 0,
});

const matchingSubcategoryName = name => ({ $regex: `^${escapeRegex(name.trim())}$`, $options: "i" });

class CategoryService {

static async updateSubcategory(categoryId, subId, { name, isVisible }) {
    try {
        const child = await Subcategory.findOne({ _id: subId, category: categoryId });
        if (!child || !await Category.exists({ _id: categoryId })) {
            throw new NotFoundError("Subcategory not found in this category");
        }
        if (name !== undefined && name !== child.name) {
            if (await Subcategory.exists({
                _id: { $ne: subId }, category: categoryId, name: matchingSubcategoryName(name),
            })) throw new ConflictError("Subcategory already exists in this category");
            child.name = name;
        }
        if (isVisible !== undefined) child.isVisible = isVisible;
        await child.save();
        await invalidateAllProducts();
        logger.info("Subcategory updated", { categoryId, subId });
        return child;
    } catch (error) {
        if (error.code === 11000) throw new ConflictError("Subcategory already exists in this category");
        logger.error("Failed to update subcategory", { categoryId, subId, error: error.name });
        throw error;
    }
}

static async addSubcategory(categoryId, name) {
    if (!await Category.exists({ _id: categoryId })) {
        throw new NotFoundError("Category not found");
    }
    if (await Subcategory.exists({ category: categoryId, name: matchingSubcategoryName(name) })) {
        throw new ConflictError("Subcategory already exists in this category");
    }
    try {
        const subcategory = await Subcategory.create({ name, category: categoryId });
        logger.info("Subcategory created", { categoryId, subcategoryId: subcategory.id });
        return subcategory;
    } catch (error) {
        if (error.code === 11000) throw new ConflictError("Subcategory already exists in this category");
        throw error;
    }
}

    //addingcategory
static async addCategory(data, file) {
    try {
        const existingCategory = await Category.findOne({
            name: data.name
        });

        // Category already exists
        if (existingCategory) {

            const existingSubCategory = await Subcategory.findOne({
                name: matchingSubcategoryName(data.subCategory || ""),
                category: existingCategory._id
            });

            if (data.subCategory && !existingSubCategory) {

                const newSubCategory = new Subcategory({
                    name: data.subCategory,
                    category: existingCategory._id
                });

                await newSubCategory.save();

                logger.info(
                    `created a new sub category ${data.subCategory}`
                );

                 return {
        type: "subcategory",
        name: newSubCategory.name
    };
            }

            throw new ConflictError("Already existing category");
        }

        // Category doesn't exist
        let image = { url: "", public_id: "" };

        if (file) {
            const uploaded = await uploadFile(file.path);
            image = { url: uploaded.secure_url, public_id: uploaded.public_id };
        }

        const newCat = new Category({
            name: data.name,
            description: data.description,
            image
        });

        await newCat.save();

        if (data.subCategory && data.subCategory.toLowerCase() !== "general") {

            const newSub = new Subcategory({
                name: data.subCategory,
                category: newCat._id
            });

            await newSub.save();
        }

        logger.info(`created a new category ${data.name}`);

       return {
    type: "category",
    name: newCat.name
};

    } catch (error) {

        logger.error("failed to add category", error);
        throw error;
    }
}


//getting all categories

static async getcategories(page, search, filter) {
    try {
        const currentPage = page || 1
        const limit = 8
        const skip = (currentPage - 1) * limit

        const query = {}

        
        if (search) {
            query.$or = [
                {
                    name: {
                        $regex: escapeRegex(search),
                        $options: "i"
                    }
                }
            ]
        }

        // Filter
        if (filter) {

            if (filter === "visible") {
                query.isVisible = true
            }

            if (filter === "notvisible") {
                query.isVisible = false
            }
        }

       
        const totalCategries = await Category.countDocuments(query)
        const globalTotal = Object.keys(query).length ? await Category.countDocuments() : totalCategries

        // Total pages
        const totalPages = Math.ceil(
            totalCategries / limit
        )

        
        const categories = await Category
            .find(query)
            .skip(skip)
            .limit(limit)
            .lean()

        const { categoryCounts } = await countProducts(categories)

        logger.info("Successfully fetched all categories")

        return {
            categories: categories.map(category => withProductCount(category, categoryCounts)),
            totalCategries,
            globalTotal,
            totalPages
        }

    } catch (error) {

        logger.error(
            "Failed to get categories",
            error
        )

        throw error
    }
}


//get category by id

static async getCategory(id) {
    try {
        const category = await Category.findById(id).lean();

        if (!category) {
            throw new NotFoundError("category not found");
        }

        const subCategories = await Subcategory.find({
            category: category._id
        }).sort({ name: 1, _id: 1 }).lean();
        const { categoryCounts, subcategoryCounts } = await countProducts([category], subCategories);

        logger.info("successfully fetched category");

        return {
            category: withProductCount(category, categoryCounts),
            subCategories: subCategories.map(subcategory => withProductCount(subcategory, subcategoryCounts)),
        };

    } catch (error) {
        logger.error("failed to get category", error);
        throw error;
    }
}


static async deleteCategory(id) {
  try {
    const uncategorisedId = config.UncategorisedId;
    
    if (String(id) === String(uncategorisedId)) {
      throw new AuthorizationError("Uncategorised category cannot be deleted");
    }

   
    const category = await Category.findById(id);
    if (!category) {
      throw new NotFoundError("category not found");
    }

    const subs = await Subcategory.find({ category: id });

    for (const sub of subs) {
      
      let name = sub.name;
      let n = 0;
      while (await Subcategory.exists({ category: uncategorisedId, name })) {
        n++;
        name =
          n === 1
            ? `${sub.name} (${category.name})`
            : `${sub.name} (${category.name} ${n})`;
      }

      sub.name = name;
      sub.category = uncategorisedId;
      await sub.save();
    }

    const publicId = category.image?.public_id;

    await category.deleteOne();
    await invalidateAllProducts();

    if (publicId) {
      await destroyFile(publicId);
    }

    logger.info(`successfully deleted category ${category.name} `);
    return true;
  } catch (error) {
    logger.error("failed to delete category", error);
    throw error;
  }
}

//update category
static async UpdateCategory(data, id, file) {
  try {
    const category = await Category.findById(id);

    if (!category) {
      throw new NotFoundError("category not found");
    }

    if (data.name !== undefined) category.name = data.name;
    if (data.description !== undefined) category.description = data.description;

    if (file) {
      const oldPublicId = category.image?.public_id;

      const uploaded = await uploadFile(file.path);
      category.image = { url: uploaded.secure_url, public_id: uploaded.public_id };

      if (oldPublicId) {
        await destroyFile(oldPublicId);
      }
    }

    await category.save();
    if (data.name !== undefined) await invalidateAllProducts();

    if (data.subCategory) {
      const exists = await Subcategory.exists({
        name: matchingSubcategoryName(data.subCategory),
        category: id,
      });

      if (!exists) {
        await Subcategory.create({
          name: data.subCategory,
          category: id,
        });
      }
    }

    logger.info(`${category.name} updated successfully`);
    return true;
  } catch (error) {
    if (error.code === 11000) {
      throw new ConflictError("a category with this name already exists");
    }
    logger.error("failed to update category", error);
    throw error;
  }
}


//visibility

static async hideCategory(id){
    try{
        const category = await Category.findById(id)
        if(!category){
           throw new NotFoundError('category not found')
        }

        category.isVisible = false
        await category.save()
        await invalidateAllProducts()

        logger.info('succesfully hide the category')
        return true
    }catch(error){
        logger.error('failed to hide category',error)
        throw error
    }
}

static async unHidecategory(id){
    try{
        const uncategorisedId = config.UncategorisedId;

    if (String(id) === String(uncategorisedId)) {
      throw new AuthorizationError(
    "The Uncategorised category must remain hidden."
);
    }
 
        const category = await Category.findById(id)
        if(!category){
           throw new NotFoundError('category not found')
        }

        category.isVisible = true
        await category.save()
        await invalidateAllProducts()

        logger.info('succesfully unhide the category')
        return true

    }catch(error){
        logger.error('failed to unhide category',error)
        throw error
    }
}

//delete subcategory

static async deleteSubcategory(id, subId) {
    try {

        const deleteSUb = await Subcategory.deleteOne({
            _id: subId,
            category: id
        });

        if (deleteSUb.deletedCount === 0) {
            throw new NotFoundError("subcategory not found");
        }

        const productIds = await Product.distinct("_id", { subCategory: subId });
        if (productIds.length) await invalidateProducts(productIds);
        logger.info("subcategory deleted successfully");

        return true;

    } catch (error) {
        logger.error("failed to delete subcategory", error);
        throw error;
    }
}

static async getallcategories(){
    try{
        const categories = await Category.find().lean()
        if(categories.length === 0){
            throw new NotFoundError('failed to get categories')
        }

        logger.info('succefullu fetched all categories')
        const { categoryCounts } = await countProducts(categories)
        return categories.map(category => withProductCount(category, categoryCounts))
    }catch(error){
        logger.error('failed to get all categories')
        throw error
    }
}

}



module.exports = CategoryService