(() => {
    const labels = {
        within_sla: "Within SLA",
        at_risk: "At Risk",
        breached: "Breached",
        met: "Met",
        not_tracked: "Not Tracked"
    };

    function element(tag, className, text) {
        const node = document.createElement(tag);

        if (className) {
            node.className = className;
        }

        if (text !== undefined) {
            node.textContent = text;
        }

        return node;
    }

    function formatDuration(value) {
        if (
            value === null ||
            value === undefined ||
            value === "" ||
            !Number.isFinite(Number(value))
        ) {
            return "N/A";
        }

        const minutes = Math.max(
            0,
            Math.round(Number(value))
        );

        const days = Math.floor(minutes / 1440);
        const hours = Math.floor((minutes % 1440) / 60);
        const remaining = minutes % 60;

        const parts = [];

        if (days) parts.push(`${days}d`);
        if (hours) parts.push(`${hours}h`);
        if (remaining) parts.push(`${remaining}m`);

        return parts.length
            ? parts.join(" ")
            : "0m";
    }

    function formatPercentage(value) {
        if (
            value === null ||
            value === undefined ||
            !Number.isFinite(Number(value))
        ) {
            return "N/A";
        }

        return `${Number(value).toFixed(1)}%`;
    }

    function formatDate(value) {
        if (!value) return "Not recorded";

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return "Not recorded";
        }

        return date.toLocaleString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit"
        });
    }

    function formatLabel(value) {
        return String(value || "Unknown")
            .replaceAll("_", " ")
            .replace(/\b\w/g, letter =>
                letter.toUpperCase()
            );
    }

    function formatTicketId(id) {
        return `HD-${String(id).padStart(4, "0")}`;
    }

    async function request(url, options = {}) {
        const response = await fetch(url, {
            cache: "no-store",
            ...options,
            headers: {
                "Content-Type": "application/json",
                ...options.headers
            }
        });

        if (response.status === 401) {
            window.location.replace("/login.html");

            throw new Error("Your session has expired.");
        }

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(
                data.message || "Unable to retrieve SLA information."
            );
        }

        return data;
    }

    function normalizeStatus(status) {
        return Object.hasOwn(labels, status)
            ? status
            : "not_tracked";
    }

    function createStatus(status) {
        const safeStatus = normalizeStatus(status);

        return element(
            "span",
            `sla-status ${safeStatus}`,
            labels[safeStatus]
        );
    }

    function getTargetData(ticket, type) {
        const response = type === "response";

        return {
            label: response
                ? "First response"
                : "Resolution",

            status: normalizeStatus(
                response
                    ? ticket.response_sla_status
                    : ticket.resolution_sla_status
            ),

            target: response
                ? ticket.sla_response_minutes
                : ticket.sla_resolution_minutes,

            due: response
                ? ticket.response_due_at
                : ticket.resolution_due_at,

            completedAt: response
                ? ticket.first_response_at
                : ticket.resolved_at,

            remaining: response
                ? ticket.response_remaining_minutes
                : ticket.resolution_remaining_minutes,

            actual: response
                ? ticket.actual_response_minutes
                : ticket.actual_resolution_minutes
        };
    }

    function describeTarget(data) {
        if (data.status === "not_tracked") {
            return "Historical SLA not tracked";
        }

        if (data.remaining !== null &&
            data.remaining !== undefined &&
            Number.isFinite(Number(data.remaining))) {

            const remaining = Number(data.remaining);

            if (remaining < 0) {
                return `${formatDuration(
                    Math.abs(remaining)
                )} overdue`;
            }

            return `${formatDuration(remaining)} remaining`;
        }

        if (data.status === "met") {
            return data.actual !== null &&
                data.actual !== undefined
                    ? `Completed in ${formatDuration(data.actual)}`
                    : "Completed on time";
        }

        if (data.status === "breached") {
            if (data.actual !== null &&
                data.actual !== undefined &&
                data.target !== null &&
                data.target !== undefined) {

                return `Completed ${formatDuration(
                    Math.max(
                        0,
                        Number(data.actual) - Number(data.target)
                    )
                )} late`;
            }

            return "Required target was not met";
        }

        return "Awaiting completion";
    }

    function calculateProgress(data) {
        if (
            data.status === "not_tracked" ||
            !Number.isFinite(Number(data.target)) ||
            Number(data.target) <= 0
        ) {
            return null;
        }

        if (data.status === "breached") {
            return 100;
        }

        if (
            data.remaining !== null &&
            data.remaining !== undefined &&
            Number.isFinite(Number(data.remaining))
        ) {
            const elapsed =
                Number(data.target) - Number(data.remaining);

            return Math.max(
                0,
                Math.min(
                    100,
                    elapsed / Number(data.target) * 100
                )
            );
        }

        if (
            data.actual !== null &&
            data.actual !== undefined &&
            Number.isFinite(Number(data.actual))
        ) {
            return Math.max(
                0,
                Math.min(
                    100,
                    Number(data.actual) / Number(data.target) * 100
                )
            );
        }

        return data.status === "met" ? 100 : null;
    }

    function createProgress(value, status) {
        const bar = element("div", "sla-progress");

        const fill = element(
            "div",
            `sla-progress-fill ${normalizeStatus(status)}`
        );

        const percent = Math.max(
            0,
            Math.min(100, Number(value) || 0)
        );

        fill.style.width = `${percent}%`;

        bar.setAttribute("role", "progressbar");
        bar.setAttribute("aria-label", "SLA target time consumed");
        bar.setAttribute("aria-valuemin", "0");
        bar.setAttribute("aria-valuemax", "100");
        bar.setAttribute("aria-valuenow", String(Math.round(percent)));

        bar.appendChild(fill);

        return bar;
    }

    function createDeadlineCell(ticket, type) {
        const data = getTargetData(ticket, type);

        const container = element(
            "div",
            "sla-deadline-cell"
        );

        container.appendChild(
            createStatus(data.status)
        );

        const progress = calculateProgress(data);

        if (progress !== null) {
            container.appendChild(
                createProgress(progress, data.status)
            );
        }

        container.appendChild(
            element(
                "small",
                `sla-time-label ${data.status}`,
                describeTarget(data)
            )
        );

        return container;
    }

    function createDetailRow(label, value) {
        const row = element(
            "div",
            "sla-detail-row"
        );

        row.append(
            element("span", "", label),
            element("strong", "", value)
        );

        return row;
    }

    function createTargetCard(ticket, type) {
        const data = getTargetData(ticket, type);

        const card = element(
            "div",
            "sla-detail-card"
        );

        card.append(
            element("h4", "", data.label),
            createDeadlineCell(ticket, type),
            createDetailRow(
                "Applied SLA target",
                formatDuration(data.target)
            ),
            createDetailRow(
                "Deadline",
                formatDate(data.due)
            ),
            createDetailRow(
                type === "response"
                    ? "First response at"
                    : "Resolved at",
                formatDate(data.completedAt)
            ),
            createDetailRow(
                "Actual time taken",
                formatDuration(data.actual)
            )
        );

        return card;
    }

    function renderTicketDetails(container, ticket) {
        const heading = element(
            "div",
            "sla-detail-heading"
        );

        heading.append(
            element(
                "h3",
                "",
                `${formatTicketId(ticket.ticket_id)} · ${ticket.title}`
            ),

            element(
                "p",
                "",
                `${formatLabel(ticket.priority)} priority · ${
                    formatLabel(ticket.status)
                } · ${
                    ticket.assigned_name || "Unassigned"
                }`
            )
        );

        const grid = element(
            "div",
            "sla-detail-grid"
        );

        grid.append(
            createTargetCard(ticket, "response"),
            createTargetCard(ticket, "resolution")
        );

        container.replaceChildren(
            heading,
            grid
        );
    }

    async function fetchTicket(id) {
        const data = await request(
            `/api/sla/tickets/${id}`
        );

        return data.ticket;
    }

    window.HelpdeskSLA = {
        element,
        request,
        formatDuration,
        formatPercentage,
        formatDate,
        formatLabel,
        formatTicketId,
        createStatus,
        createDeadlineCell,
        renderTicketDetails,
        fetchTicket
    };

    function createDashboardStat(
        label,
        value,
        iconClass,
        color
    ) {
        const card = element(
            "div",
            "sla-stat-card"
        );

        const iconBox = element(
            "div",
            `sla-stat-icon ${color}`
        );

        iconBox.appendChild(
            element("i", iconClass)
        );

        const content = element("div");

        content.append(
            element("p", "", label),
            element("h2", "", value)
        );

        card.append(
            iconBox,
            content
        );

        return card;
    }

    async function initializeDashboard() {
        const dashboard = document.querySelector(
            ".dashboard"
        );

        if (
            !dashboard ||
            document.getElementById("slaDashboardPanel")
        ) {
            return;
        }

        const panel = element(
            "section",
            "panel sla-dashboard-panel"
        );

        panel.id = "slaDashboardPanel";

        const header = element(
            "div",
            "panel-header"
        );

        const heading = element("div");

        heading.append(
            element("h3", "", "SLA performance"),
            element(
                "p",
                "",
                "Service compliance for accessible tickets"
            )
        );

        const link = element(
            "a",
            "secondary-button",
            "View SLA Management"
        );

        link.href = "/sla.html";

        header.append(
            heading,
            link
        );

        const body = element(
            "div",
            "sla-panel-body"
        );

        const status = element(
            "p",
            "sla-time-label",
            "Loading SLA performance..."
        );

        body.appendChild(status);

        panel.append(
            header,
            body
        );

        const statsGrid = dashboard.querySelector(
            ".stats-grid"
        );

        const pageHeading = dashboard.querySelector(
            ".page-heading"
        );

        if (statsGrid) {
            statsGrid.after(panel);
        } else if (pageHeading) {
            pageHeading.after(panel);
        } else {
            dashboard.prepend(panel);
        }

        let loading = false;

        async function refresh() {
            if (loading || document.hidden) return;

            loading = true;

            try {
                const data = await request(
                    "/api/sla/summary"
                );

                const stats = data.stats;

                const grid = element(
                    "div",
                    "sla-stats-grid"
                );

                grid.append(
                    createDashboardStat(
                        "Overall compliance",
                        formatPercentage(stats.overall_compliance),
                        "fa-solid fa-shield-halved",
                        "purple"
                    ),

                    createDashboardStat(
                        "Within SLA",
                        stats.within_sla,
                        "fa-solid fa-circle-check",
                        "green"
                    ),

                    createDashboardStat(
                        "At risk",
                        stats.at_risk,
                        "fa-solid fa-hourglass-half",
                        "orange"
                    ),

                    createDashboardStat(
                        "Overdue resolutions",
                        stats.breached,
                        "fa-solid fa-circle-exclamation",
                        "red"
                    )
                );

                body.replaceChildren(grid);

            } catch (error) {
                body.replaceChildren(
                    element(
                        "p",
                        "sla-message error",
                        error.message
                    )
                );

            } finally {
                loading = false;
            }
        }

        await refresh();

        window.setInterval(
            refresh,
            60000
        );
    }

    function initializeTicketModal() {
        const modal = document.getElementById(
            "ticketModal"
        );

        const ticketId = document.getElementById(
            "ticketId"
        );

        const formError = document.getElementById(
            "formError"
        );

        if (!modal || !ticketId || !formError) {
            return;
        }

        if (document.getElementById("ticketSLASection")) {
            return;
        }

        const section = element(
            "section",
            "sla-inline-section"
        );

        section.id = "ticketSLASection";
        section.hidden = true;

        const header = element(
            "div",
            "sla-inline-heading"
        );

        const heading = element("div");

        const title = element("h3");

        title.append(
            element("i", "fa-solid fa-stopwatch"),
            document.createTextNode("Service level agreement")
        );

        heading.append(
            title,
            element(
                "p",
                "",
                "First response and resolution targets"
            )
        );

        const refreshButton = element(
            "button",
            "icon-button"
        );

        refreshButton.type = "button";
        refreshButton.title = "Refresh SLA";
        refreshButton.setAttribute(
            "aria-label",
            "Refresh SLA"
        );

        refreshButton.appendChild(
            element("i", "fa-solid fa-rotate-right")
        );

        header.append(
            heading,
            refreshButton
        );

        const content = element("div");

        section.append(
            header,
            content
        );

        const comments = document.getElementById(
            "commentsSection"
        );

        if (comments) {
            comments.before(section);
        } else {
            formError.before(section);
        }

        let activeId = "";
        let generation = 0;
        let loading = false;

        async function refresh() {
            if (!modal.open || !ticketId.value || loading) {
                return;
            }

            const id = ticketId.value;
            const token = ++generation;

            activeId = id;
            section.hidden = false;
            loading = true;
            refreshButton.disabled = true;

            try {
                const ticket = await fetchTicket(id);

                if (
                    generation !== token ||
                    !modal.open ||
                    ticketId.value !== id
                ) {
                    return;
                }

                renderTicketDetails(
                    content,
                    ticket
                );

            } catch (error) {
                if (
                    generation === token &&
                    modal.open &&
                    ticketId.value === id
                ) {
                    content.replaceChildren(
                        element(
                            "p",
                            "sla-message error",
                            error.message
                        )
                    );
                }

            } finally {
                if (generation === token) {
                    loading = false;
                    refreshButton.disabled = false;
                }
            }
        }

        function synchronize() {
            if (!modal.open || !ticketId.value) {
                generation++;
                activeId = "";
                loading = false;
                refreshButton.disabled = false;
                section.hidden = true;
                content.replaceChildren();
                return;
            }

            if (ticketId.value !== activeId) {
                generation++;
                loading = false;

                content.replaceChildren(
                    element(
                        "p",
                        "sla-time-label",
                        "Loading SLA information..."
                    )
                );

                refresh();
            }
        }

        refreshButton.addEventListener(
            "click",
            refresh
        );

        const modalObserver = new MutationObserver(
            synchronize
        );

        modalObserver.observe(modal, {
            attributes: true,
            attributeFilter: ["open"]
        });

        [
            "commentMessage",
            "assignmentMessage"
        ].forEach(id => {
            const message = document.getElementById(id);

            if (!message) return;

            const observer = new MutationObserver(() => {
                if (
                    modal.open &&
                    message.textContent.trim() &&
                    !message.classList.contains("error")
                ) {
                    refresh();
                }
            });

            observer.observe(message, {
                childList: true,
                characterData: true,
                subtree: true
            });
        });

        window.setInterval(() => {
            if (modal.open && !document.hidden) {
                refresh();
            }
        }, 60000);

        synchronize();
    }

    async function initialize() {
        const user = await window.helpdeskSession;

        if (!user) return;

        const pathname = window.location.pathname;

        if (
            pathname === "/" ||
            pathname === "/index.html"
        ) {
            await initializeDashboard();
        }

        if (pathname === "/tickets.html") {
            initializeTicketModal();
        }
    }

    initialize().catch(error => {
        console.error(error.message);
    });
})();