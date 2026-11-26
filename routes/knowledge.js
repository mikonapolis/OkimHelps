
const express = require("express");

const {
    getCategories,
    getKnowledgeStats,
    getArticles,
    getArticleById,
    recordView,
    createArticle,
    updateArticle,
    voteArticle
} = require("../controllers/knowledgeController");

const {
    requireRole
} = require("../middleware/authMiddleware");

const router = express.Router();

router.param("id", (req, res, next, id) => {
    const articleId = Number(id);

    if (
        !/^\d+$/.test(id) ||
        !Number.isInteger(articleId) ||
        articleId <= 0 ||
        articleId > 2147483647
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid article ID."
        });
    }

    next();
});

router.get(
    "/categories",
    getCategories
);

router.get(
    "/stats",
    getKnowledgeStats
);

router.get(
    "/articles",
    getArticles
);

router.get(
    "/articles/:id",
    getArticleById
);

router.post(
    "/articles",
    requireRole("admin", "technician"),
    createArticle
);

router.put(
    "/articles/:id",
    requireRole("admin", "technician"),
    updateArticle
);

router.post(
    "/articles/:id/view",
    recordView
);

router.put(
    "/articles/:id/vote",
    voteArticle
);

module.exports = router;
