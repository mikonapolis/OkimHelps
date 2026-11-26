const express = require("express");

const {
    getOverview,
    getSummary,
    getTrends,
    getDepartments,
    getTechnicians,
    getCategories,
    getPriorities,
    getStatuses,
    getSLAReport,
    getKnowledgeReport,
    exportReport
} = require("../controllers/reportController");

const {
    requireRole
} = require("../middleware/authMiddleware");

const router = express.Router();

router.use(requireRole("admin"));

router.get("/overview", getOverview);

router.get("/summary", getSummary);

router.get("/trends", getTrends);

router.get("/departments", getDepartments);

router.get("/technicians", getTechnicians);

router.get("/categories", getCategories);

router.get("/priorities", getPriorities);

router.get("/statuses", getStatuses);

router.get("/sla", getSLAReport);

router.get("/knowledge", getKnowledgeReport);

router.get("/export/:type", exportReport);

module.exports = router;