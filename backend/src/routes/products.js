const express = require("express");
const pool = require("../db");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

const MAX_IMAGE_CHARS = 7 * 1024 * 1024; // ~5 MB image once base64-encoded

// Returns an error message string, or null when the product fields are fine.
// With partial = true (edits), missing fields are allowed.
function checkProductFields({ name, price, qty, unit, desc, image }, partial = false) {
  if (!partial || name !== undefined) {
    const n = String(name || "").trim();
    if (n.length < 2 || n.length > 120) return "Product name must be between 2 and 120 characters.";
  }
  if (!partial || (price !== undefined && price !== null && price !== "")) {
    const p = Number(price);
    if (!Number.isFinite(p) || p <= 0) return "Price must be a number greater than zero.";
    if (p > 100000) return "Price cannot be more than 1,00,000.";
  }
  if (!partial || (qty !== undefined && qty !== null && qty !== "")) {
    const q = Number(qty);
    if (!Number.isInteger(q) || q <= 0) return "Quantity must be a whole number greater than zero.";
    if (q > 100000) return "Quantity cannot be more than 1,00,000.";
  }
  if (!partial && !String(unit || "").trim()) return "Please choose a unit (kg, dozen, etc.).";
  if (desc !== undefined && desc !== null && String(desc).length > 1000) {
    return "Description is too long (maximum 1000 characters).";
  }
  if (image) {
    if (typeof image !== "string" || !/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(image)) {
      return "Product image must be a JPG, PNG, WEBP or GIF file.";
    }
    if (image.length > MAX_IMAGE_CHARS) return "Image is too large. Please upload one under 5 MB.";
  }
  return null;
}

// Admin-only: fetch all products (active + inactive)
router.get("/admin", requireAuth, requireRole(["admin"]), async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT p.id, p.name, p.category, p.price, p.qty, p.unit, p.emoji, p.image,
              p.description AS \`desc\`, p.is_active, p.created_at,
              u.name AS seller
       FROM products p
       JOIN users u ON u.id = p.seller_id
       ORDER BY p.created_at DESC`
    );
    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch products", error: error.message });
  }
});

router.get("/", async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT p.id, p.name, p.category, p.price, p.qty, p.unit, p.emoji, p.image, p.description AS \`desc\`,
              u.name AS seller
       FROM products p
       JOIN users u ON u.id = p.seller_id
       WHERE p.is_active = 1
       ORDER BY p.created_at DESC`
    );
    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch products", error: error.message });
  }
});

router.get("/mine", requireAuth, requireRole(["farmer", "admin"]), async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT p.id, p.name, p.category, p.price, p.qty, p.unit, p.emoji, p.image, p.description AS \`desc\`,
              u.name AS seller
       FROM products p
       JOIN users u ON u.id = p.seller_id
       WHERE p.is_active = 1 AND p.seller_id = ?
       ORDER BY p.created_at DESC`,
      [req.user.id]
    );
    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch your products", error: error.message });
  }
});

router.post("/", requireAuth, requireRole(["farmer", "admin"]), async (req, res) => {
  try {
    const { name, category, price, qty, unit, emoji = "🌾", image = null, desc = "" } = req.body;
    const fieldError = checkProductFields({ name, price, qty, unit, desc, image });
    if (fieldError) {
      return res.status(400).json({ message: fieldError });
    }

    const [result] = await pool.query(
      "INSERT INTO products (seller_id, name, category, price, qty, unit, emoji, image, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [req.user.id, name, category || "other", Number(price), Number(qty), unit, emoji, image, desc]
    );

    return res.status(201).json({
      id: result.insertId,
      seller_id: req.user.id,
      name,
      category: category || "other",
      price: Number(price),
      qty: Number(qty),
      unit,
      emoji,
      image,
      desc
    });
  } catch (error) {
    console.error("[create product]", error.message);
    return res.status(500).json({ message: "Could not save the product. Please try again." });
  }
});

router.put("/:id", requireAuth, requireRole(["farmer", "admin"]), async (req, res) => {
  try {
    const productId = Number(req.params.id);
    const { name, category, price, qty, unit, emoji, image, desc } = req.body;
    if (!productId) {
      return res.status(400).json({ message: "Invalid product id" });
    }

    const [existingRows] = await pool.query("SELECT seller_id FROM products WHERE id = ?", [productId]);
    if (existingRows.length === 0) {
      return res.status(404).json({ message: "Product not found" });
    }
    const isOwner = Number(existingRows[0].seller_id) === Number(req.user.id);
    if (req.user.role !== "admin" && !isOwner) {
      return res.status(403).json({ message: "You can update only your own products" });
    }

    const fieldError = checkProductFields({ name, price, qty, unit, desc, image }, true);
    if (fieldError) {
      return res.status(400).json({ message: fieldError });
    }

    const priceNum =
      price === undefined || price === null || price === "" ? null : Number(price);
    const qtyNum = qty === undefined || qty === null || qty === "" ? null : Number(qty);

    const [result] = await pool.query(
      `UPDATE products
       SET name = COALESCE(?, name),
           category = COALESCE(?, category),
           price = COALESCE(?, price),
           qty = COALESCE(?, qty),
           unit = COALESCE(?, unit),
           emoji = COALESCE(?, emoji),
           image = COALESCE(?, image),
           description = COALESCE(?, description)
       WHERE id = ?`,
      [
        name || null,
        category || null,
        priceNum !== null && !Number.isNaN(priceNum) ? priceNum : null,
        qtyNum !== null && !Number.isNaN(qtyNum) ? qtyNum : null,
        unit || null,
        emoji || null,
        image || null,
        desc || null,
        productId
      ]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Product not found" });
    }
    return res.json({ message: "Product updated successfully" });
  } catch (error) {
    return res.status(500).json({ message: "Failed to update product", error: error.message });
  }
});

router.delete("/:id", requireAuth, requireRole(["farmer", "admin"]), async (req, res) => {
  try {
    const productId = Number(req.params.id);
    if (!productId) {
      return res.status(400).json({ message: "Invalid product id" });
    }

    const [existingRows] = await pool.query("SELECT seller_id FROM products WHERE id = ?", [productId]);
    if (existingRows.length === 0) {
      return res.status(404).json({ message: "Product not found" });
    }
    const isOwner = Number(existingRows[0].seller_id) === Number(req.user.id);
    if (req.user.role !== "admin" && !isOwner) {
      return res.status(403).json({ message: "You can delete only your own products" });
    }

    await pool.query("UPDATE products SET is_active = 0 WHERE id = ?", [productId]);
    return res.json({ message: "Product removed successfully" });
  } catch (error) {
    return res.status(500).json({ message: "Failed to remove product", error: error.message });
  }
});

module.exports = router;
