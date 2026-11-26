const express = require("express");

const {
    getPolicies,
    updatePolicy,
    getSummary,
    getSLATickets,
    getTicketSLA
} = require("../controllers/slaController");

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

router.get(
    "/policies",
    getPolicies
);

router.put(
    "/policies/:priority",
    requireRole("admin"),
    updatePolicy
);

router.get(
    "/summary",
    getSummary
);

router.get(
    "/tickets",
    getSLATickets
);

router.get(
    "/tickets/:id",
    getTicketSLA
);

module.exports = router;