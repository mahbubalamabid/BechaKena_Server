import express from "express";
import multer from "multer";

const router = express.Router();

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(
        new Error(
          "Invalid file type. Only JPG, PNG, WebP, and GIF images are allowed."
        )
      );
      return;
    }
    cb(null, true);
  },
});

router.post("/image", (req, res) => {
  upload.single("image")(req, res, async (uploadErr) => {
    if (uploadErr) {
      if (uploadErr.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          success: false,
          message: "Image file size must be 5 MB or smaller.",
        });
      }
      return res.status(400).json({
        success: false,
        message: uploadErr.message || "Invalid image upload.",
      });
    }

    try {
      if (!req.file) {
        return res
          .status(400)
          .json({ success: false, message: "Please select an image file." });
      }

      const apiKey = process.env.IMGBB_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          success: false,
          message: "Image upload service is not configured on the server.",
        });
      }

      const formData = new FormData();
      formData.append("key", apiKey);
      formData.append("image", req.file.buffer.toString("base64"));
      if (req.file.originalname) {
        formData.append("name", req.file.originalname.replace(/\.[^/.]+$/, ""));
      }

      const imgbbRes = await fetch("https://api.imgbb.com/1/upload", {
        method: "POST",
        body: formData,
      });

      const imgbbData = await imgbbRes.json().catch(() => null);

      if (!imgbbRes.ok || !imgbbData?.success || !imgbbData?.data?.url) {
        return res.status(502).json({
          success: false,
          message:
            imgbbData?.error?.message ||
            "ImgBB rejected the image upload. Please try another image.",
        });
      }

      return res.status(200).json({
        success: true,
        url: imgbbData.data.display_url || imgbbData.data.url,
        deleteUrl: imgbbData.data.delete_url || null,
      });
    } catch (error) {
      console.error("ImgBB upload error:", error.message);
      return res.status(500).json({
        success: false,
        message: "Failed to upload image. Please try again.",
      });
    }
  });
});

export default router;
