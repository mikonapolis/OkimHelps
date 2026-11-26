
const express = require("express");

const {
    getUsers,
    getDepartments,
    updateUser
} = require("../controllers/userController");

const {
    requireAuth,
    requireRole
} = require("../middleware/authMiddleware");

const router = express.Router();

router.use(requireAuth);
router.use(requireRole("admin"));

router.get("/", getUsers);

router.get("/departments", getDepartments);

router.put("/:id", updateUser);

module.exports = router;
