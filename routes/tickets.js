
const express = require("express");

const {
    getCategories,
    getTickets,
    getTicketById,
    createTicket,
    updateTicket
} = require("../controllers/ticketController");

const {
    getTechnicians,
    assignTicket
} = require("../controllers/assignmentController");

const {
    getComments,
    createComment
} = require("../controllers/commentController");

const {
    archiveTicket,
    restoreTicket,
    getArchivedTickets
} = require("../controllers/archiveController");

const {
    getActivity
} = require("../controllers/activityController");

const {
    requireRole
} = require("../middleware/authMiddleware");

const router = express.Router();

router.param("id", (req, res, next, id) => {
    const ticketId = Number(id);

    if (
        !/^\d+$/.test(id) ||
        !Number.isInteger(ticketId) ||
        ticketId <= 0 ||
        ticketId > 2147483647
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid ticket ID."
        });
    }

    next();
});

router.get("/categories", getCategories);

router.get(
    "/technicians",
    requireRole("admin"),
    getTechnicians
);

router.get(
    "/archived",
    requireRole("admin"),
    getArchivedTickets
);

router.get("/", getTickets);

router.get("/:id", getTicketById);

router.get("/:id/comments", getComments);

router.post("/:id/comments", createComment);

router.get("/:id/activity", getActivity);

router.post("/", createTicket);

router.put(
    "/:id",
    requireRole("admin", "technician"),
    updateTicket
);

router.patch(
    "/:id/assign",
    requireRole("admin"),
    assignTicket
);

router.patch(
    "/:id/archive",
    requireRole("admin"),
    archiveTicket
);

router.patch(
    "/:id/restore",
    requireRole("admin"),
    restoreTicket
);

router.delete(
    "/:id",
    requireRole("admin"),
    archiveTicket
);

module.exports = router;

