import {
  isValidHttpUrl,
  isValidObjectId,
  sanitizeString,
} from "../../utils/validators.js";
import {
  getPublicCategoriesFromDB,
  getAllCategoriesForAdminFromDB,
  findCategoryByIdFromDB,
  createCategoryInDB,
  updateCategoryInDB,
  countListingsInCategoryFromDB,
  deleteCategoryFromDB,
} from "./model.js";

export async function getPublicCategories(req, res) {
  try {
    const categories = await getPublicCategoriesFromDB();
    return res.status(200).json(categories);
  } catch (error) {
    console.error("Error fetching categories:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch categories." });
  }
}

export async function adminGetCategories(req, res) {
  try {
    const categories = await getAllCategoriesForAdminFromDB();
    return res.status(200).json(categories);
  } catch (error) {
    console.error("Error fetching admin categories:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch categories." });
  }
}

export async function adminCreateCategory(req, res) {
  try {
    const name = sanitizeString(req.body.name, 80);
    const description = sanitizeString(req.body.description, 400);
    const image =
      typeof req.body.image === "string" ? req.body.image.trim() : "";
    const isActive =
      typeof req.body.isActive === "boolean" ? req.body.isActive : true;

    if (name.length < 2) {
      return res.status(400).json({
        success: false,
        message: "Category name must be at least 2 characters long.",
      });
    }

    if (image && !isValidHttpUrl(image)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid category image URL.",
      });
    }

    const created = await createCategoryInDB({
      name,
      description,
      image,
      isActive,
    });

    return res.status(201).json({
      success: true,
      message: "Category created successfully.",
      category: created,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "A category with this name already exists.",
      });
    }
    console.error("Error creating category:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to create category." });
  }
}

export async function adminUpdateCategory(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid category ID." });
    }

    const existing = await findCategoryByIdFromDB(id);
    if (!existing) {
      return res
        .status(404)
        .json({ success: false, message: "Category not found." });
    }

    const updateData = {};
    if (typeof req.body.name === "string") {
      const name = sanitizeString(req.body.name, 80);
      if (name.length < 2) {
        return res.status(400).json({
          success: false,
          message: "Category name must be at least 2 characters long.",
        });
      }
      updateData.name = name;
    }

    if (typeof req.body.description === "string") {
      updateData.description = sanitizeString(req.body.description, 400);
    }

    if (typeof req.body.image === "string") {
      const image = req.body.image.trim();
      if (image && !isValidHttpUrl(image)) {
        return res.status(400).json({
          success: false,
          message: "Invalid image URL.",
        });
      }
      updateData.image = image;
    }

    if (typeof req.body.isActive === "boolean") {
      updateData.isActive = req.body.isActive;
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one category field is required to update.",
      });
    }

    await updateCategoryInDB(id, updateData);
    const updated = await findCategoryByIdFromDB(id);

    return res.status(200).json({
      success: true,
      message: "Category updated successfully.",
      category: updated,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Another category with this name already exists.",
      });
    }
    console.error("Error updating category:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update category." });
  }
}

export async function adminDeleteCategory(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid category ID." });
    }

    const existing = await findCategoryByIdFromDB(id);
    if (!existing) {
      return res
        .status(404)
        .json({ success: false, message: "Category not found." });
    }

    const attachedCount = await countListingsInCategoryFromDB(id);
    if (attachedCount > 0) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete "${existing.name}" because ${attachedCount} listing(s) still reference it. Deactivate it or reassign listings first.`,
      });
    }

    await deleteCategoryFromDB(id);
    return res.status(200).json({
      success: true,
      message: "Category deleted successfully.",
    });
  } catch (error) {
    console.error("Error deleting category:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to delete category." });
  }
}
