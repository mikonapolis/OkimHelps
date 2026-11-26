(() => {
    const byId = id => document.getElementById(id);

    const charts = new Map();

    const colors = [
        "#7c3aed",
        "#2563eb",
        "#059669",
        "#f59e0b",
        "#ef4444",
        "#0891b2",
        "#db2777",
        "#64748b"
    ];

    const priorityColors = {
        critical: "#dc2626",
        high: "#ea580c",
        medium: "#eab308",
        low: "#059669"
    };

    const statusColors = {
        open: "#2563eb",
        in_progress: "#7c3aed",
        pending: "#f59e0b",
        resolved: "#059669",
        closed: "#64748b"
    };

    const exportTypes = [
        ["tickets", "Ticket Details", "Individual ticket records and SLA results"],
        ["summary", "Executive Summary", "Overall IT service performance"],
        ["departments", "Department Performance", "Support requests by department"],
        ["technicians", "Technician Performance", "Recorded assignee workload"],
        ["categories", "Category Distribution", "Common types of support requests"],
        ["priorities", "Priority Distribution", "Ticket urgency breakdown"],
        ["statuses", "Status Distribution", "Current ticket status breakdown"],
        ["trends", "Ticket Trends", "Creation and resolution activity"],
        ["sla", "SLA Performance", "Response and resolution compliance"],
        ["knowledge", "Knowledge Base", "Lifetime article views and feedback"]
    ];

    let appliedRange = null;
    let reportGeneration = 0;
    let isLoading = false;
    let isExporting = false;
    let toastTimer;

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

    function icon(className) {
        const node = element("i", className);
        node.setAttribute("aria-hidden", "true");
        return node;
    }

    function formatNumber(value) {
        if (
            value === null ||
            value === undefined ||
            !Number.isFinite(Number(value))
        ) {
            return "N/A";
        }

        return Number(value).toLocaleString("en-US");
    }

    function formatPercent(value) {
        if (
            value === null ||
            value === undefined ||
            !Number.isFinite(Number(value))
        ) {
            return "N/A";
        }

        return `${Number(value).toFixed(1)}%`;
    }

    function formatDuration(value) {
        if (
            value === null ||
            value === undefined ||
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

        return parts.join(" ") || "0m";
    }

    function formatLabel(value) {
        return String(value || "Unknown")
            .replaceAll("_", " ")
            .replace(/\b\w/g, letter =>
                letter.toUpperCase()
            );
    }

    function formatDate(value) {
        if (!value) return "N/A";

        return new Date(value).toLocaleString("en-US", {
            timeZone: "Asia/Dubai",
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit"
        });
    }

    function getToday() {
        const parts = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Dubai",
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).formatToParts(new Date());

        const values = Object.fromEntries(
            parts.map(part => [part.type, part.value])
        );

        return `${values.year}-${values.month}-${values.day}`;
    }

    function subtractDays(date, days) {
        const result = new Date(`${date}T00:00:00Z`);

        result.setUTCDate(
            result.getUTCDate() - days
        );

        return result.toISOString().slice(0, 10);
    }

    function showToast(message, type = "success") {
        const toast = byId("toast");

        clearTimeout(toastTimer);

        toast.textContent = message;
        toast.className = `toast ${type}`;
        toast.hidden = false;

        toastTimer = setTimeout(() => {
            toast.hidden = true;
        }, 3500);
    }

    function showError(message) {
        const error = byId("reportError");

        error.textContent = message || "";
        error.hidden = !message;
    }

    async function request(url) {
        const response = await fetch(url, {
            cache: "no-store"
        });

        if (response.status === 401) {
            window.location.replace("/login.html");
            throw new Error("Your session has expired.");
        }

        if (response.status === 403) {
            window.location.replace("/");
            throw new Error("Administrator access is required.");
        }

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(
                data.message || "Unable to retrieve reports."
            );
        }

        return data;
    }

    function initializeMenu() {
        const button = byId("menuToggle");

        const mobile = window.matchMedia(
            "(max-width: 900px)"
        );

        function updateState() {
            const expanded = mobile.matches
                ? document.body.classList.contains("sidebar-open")
                : !document.body.classList.contains("sidebar-collapsed");

            button.setAttribute(
                "aria-expanded",
                String(expanded)
            );
        }

        button.addEventListener("click", () => {
            document.body.classList.toggle(
                mobile.matches
                    ? "sidebar-open"
                    : "sidebar-collapsed"
            );

            updateState();
        });

        mobile.addEventListener("change", () => {
            document.body.classList.remove(
                "sidebar-open",
                "sidebar-collapsed"
            );

            updateState();
        });

        document.addEventListener("keydown", event => {
            if (event.key === "Escape") {
                document.body.classList.remove("sidebar-open");
                updateState();
            }
        });

        updateState();
    }

    function applyPreset(preset) {
        const today = getToday();

        byId("startDate").max = today;
        byId("endDate").max = today;

        if (preset === "custom") return;

        const presets = {
            today,
            "7days": subtractDays(today, 6),
            "30days": subtractDays(today, 29),
            "90days": subtractDays(today, 89),
            month: `${today.slice(0, 7)}-01`,
            year: `${today.slice(0, 4)}-01-01`
        };

        byId("startDate").value =
            presets[preset] || presets["30days"];

        byId("endDate").value = today;
    }

    function getSelectedRange() {
        const start = byId("startDate").value;
        const end = byId("endDate").value;
        const group = byId("grouping").value;

        if (!start || !end) {
            throw new Error("Select both reporting dates.");
        }

        if (start > end) {
            throw new Error(
                "Start date cannot be later than end date."
            );
        }

        if (end > getToday()) {
            throw new Error(
                "End date cannot be in the future."
            );
        }

        const days = (
            Date.parse(`${end}T00:00:00Z`) -
            Date.parse(`${start}T00:00:00Z`)
        ) / 86400000 + 1;

        if (!Number.isFinite(days) || days < 1 || days > 366) {
            throw new Error(
                "Select a reporting period of up to 366 days."
            );
        }

        return {
            start,
            end,
            group
        };
    }

    function buildQuery(range) {
        return new URLSearchParams({
            start: range.start,
            end: range.end,
            group: range.group
        }).toString();
    }

    function createStatCard(
        label,
        value,
        iconClass,
        color,
        subtitle
    ) {
        const card = element(
            "div",
            "report-stat-card"
        );

        const iconBox = element(
            "div",
            `report-stat-icon ${color}`
        );

        iconBox.appendChild(icon(iconClass));

        const content = element(
            "div",
            "report-stat-content"
        );

        content.append(
            element("p", "", label),
            element("h2", "", value),
            element("small", "", subtitle)
        );

        card.append(iconBox, content);

        return card;
    }

    function renderSummary(summary, sla) {
        const cards = [
            [
                "Total Tickets",
                formatNumber(summary.total_tickets),
                "fa-solid fa-ticket",
                "purple",
                "Created in selected period"
            ],
            [
                "Completed Tickets",
                formatNumber(summary.completed_tickets),
                "fa-solid fa-circle-check",
                "green",
                "Currently resolved or closed"
            ],
            [
                "Active Tickets",
                formatNumber(summary.active_tickets),
                "fa-solid fa-hourglass-half",
                "orange",
                "Currently awaiting completion"
            ],
            [
                "Resolution Rate",
                formatPercent(summary.resolution_rate),
                "fa-solid fa-chart-line",
                "green",
                "Completed share of selected tickets"
            ],
            [
                "Average Response",
                formatDuration(summary.average_response_minutes),
                "fa-solid fa-comment-dots",
                "blue",
                "Recorded first responses"
            ],
            [
                "Average Resolution",
                formatDuration(summary.average_resolution_minutes),
                "fa-solid fa-stopwatch",
                "blue",
                "Currently completed tickets"
            ],
            [
                "SLA Compliance",
                formatPercent(sla.overall_compliance),
                "fa-solid fa-shield-halved",
                "purple",
                "Evaluated SLA targets"
            ],
            [
                "Archived Tickets",
                formatNumber(summary.archived_tickets),
                "fa-solid fa-box-archive",
                "gray",
                "Included in total tickets"
            ]
        ];

        byId("summaryCards").replaceChildren(
            ...cards.map(card => createStatCard(...card))
        );
    }

    function clearChart(id) {
        const existing = charts.get(id);

        if (existing) {
            existing.destroy();
            charts.delete(id);
        }

        const canvas = byId(id);

        canvas.parentElement
            .querySelector(".report-chart-message")
            ?.remove();

        canvas.hidden = false;
    }

    function chartMessage(id, message) {
        clearChart(id);

        const canvas = byId(id);

        canvas.hidden = true;

        canvas.parentElement.appendChild(
            element(
                "div",
                "report-chart-message",
                message
            )
        );
    }

    function createChart(id, configuration, hasData) {
        clearChart(id);

        if (!hasData) {
            chartMessage(
                id,
                "No data available for the selected period."
            );

            return;
        }

        if (typeof window.Chart !== "function") {
            chartMessage(
                id,
                "Chart.js could not load. Report tables remain available."
            );

            return;
        }

        try {
            const chart = new window.Chart(
                byId(id),
                configuration
            );

            charts.set(id, chart);

        } catch (error) {
            console.error(error.message);

            chartMessage(
                id,
                "Unable to display this chart."
            );
        }
    }

    function chartOptions(legend = true) {
        return {
            responsive: true,
            maintainAspectRatio: false,

            animation: {
                duration: window.matchMedia(
                    "(prefers-reduced-motion: reduce)"
                ).matches ? 0 : 350
            },

            plugins: {
                legend: {
                    display: legend,
                    position: "bottom",

                    labels: {
                        usePointStyle: true,
                        padding: 18,

                        font: {
                            size: 11,
                            family: "Inter, sans-serif"
                        }
                    }
                }
            }
        };
    }

    function axisOptions(stacked = false) {
        return {
            x: {
                stacked,

                grid: {
                    display: false
                },

                ticks: {
                    maxTicksLimit: 15,
                    color: "#71717a",
                    font: {
                        size: 10
                    }
                }
            },

            y: {
                stacked,
                beginAtZero: true,

                ticks: {
                    precision: 0,
                    color: "#71717a"
                },

                grid: {
                    color: "#efedf3"
                }
            }
        };
    }

    function renderTrends(trends) {
        const records = trends.records;

        const labels = records.map(record =>
            record.period
        );

        const created = records.map(record =>
            Number(record.tickets_created)
        );

        const resolved = records.map(record =>
            Number(record.tickets_resolved)
        );

        createChart(
            "trendsChart",
            {
                type: "line",

                data: {
                    labels,

                    datasets: [
                        {
                            label: "Tickets created",
                            data: created,
                            borderColor: "#7c3aed",
                            backgroundColor: "#7c3aed12",
                            borderWidth: 2,
                            tension: 0.3,
                            pointRadius: records.length > 60 ? 0 : 3,
                            fill: true
                        },
                        {
                            label: "Tickets resolved",
                            data: resolved,
                            borderColor: "#059669",
                            backgroundColor: "#05966912",
                            borderWidth: 2,
                            tension: 0.3,
                            pointRadius: records.length > 60 ? 0 : 3,
                            fill: true
                        }
                    ]
                },

                options: {
                    ...chartOptions(),

                    interaction: {
                        mode: "index",
                        intersect: false
                    },

                    scales: axisOptions()
                }
            },

            created.some(value => value > 0) ||
            resolved.some(value => value > 0)
        );
    }

    function renderCategories(records) {
        createChart(
            "categoryChart",
            {
                type: "doughnut",

                data: {
                    labels: records.map(
                        record => record.category_name
                    ),

                    datasets: [{
                        data: records.map(
                            record => Number(record.total_tickets)
                        ),

                        backgroundColor: records.map(
                            (_, index) => colors[index % colors.length]
                        ),

                        borderWidth: 3,
                        borderColor: "#ffffff",
                        hoverOffset: 5
                    }]
                },

                options: {
                    ...chartOptions(),
                    cutout: "65%"
                }
            },

            records.some(record =>
                Number(record.total_tickets) > 0
            )
        );
    }

    function renderPriorities(records) {
        const priorities = [
            "critical",
            "high",
            "medium",
            "low"
        ];

        const values = priorities.map(priority =>
            Number(
                records.find(
                    record => record.priority === priority
                )?.total_tickets || 0
            )
        );

        createChart(
            "priorityChart",
            {
                type: "bar",

                data: {
                    labels: priorities.map(formatLabel),

                    datasets: [{
                        label: "Tickets",
                        data: values,

                        backgroundColor: priorities.map(
                            priority => priorityColors[priority]
                        ),

                        borderRadius: 6,
                        maxBarThickness: 55
                    }]
                },

                options: {
                    ...chartOptions(false),
                    scales: axisOptions()
                }
            },

            values.some(value => value > 0)
        );
    }

    function renderStatuses(records) {
        createChart(
            "statusChart",
            {
                type: "doughnut",

                data: {
                    labels: records.map(
                        record => formatLabel(record.status)
                    ),

                    datasets: [{
                        data: records.map(
                            record => Number(record.total_tickets)
                        ),

                        backgroundColor: records.map(
                            record => statusColors[record.status] ||
                                "#a1a1aa"
                        ),

                        borderWidth: 3,
                        borderColor: "#ffffff"
                    }]
                },

                options: {
                    ...chartOptions(),
                    cutout: "65%"
                }
            },

            records.some(record =>
                Number(record.total_tickets) > 0
            )
        );
    }

    function renderDepartmentChart(records) {
        createChart(
            "departmentChart",
            {
                type: "bar",

                data: {
                    labels: records.map(
                        record => record.department_name
                    ),

                    datasets: [
                        {
                            label: "Active",
                            data: records.map(
                                record => Number(record.active_tickets)
                            ),
                            backgroundColor: "#a78bfa",
                            borderRadius: 5,
                            maxBarThickness: 55
                        },
                        {
                            label: "Completed",
                            data: records.map(
                                record => Number(record.completed_tickets)
                            ),
                            backgroundColor: "#059669",
                            borderRadius: 5,
                            maxBarThickness: 55
                        }
                    ]
                },

                options: {
                    ...chartOptions(),
                    scales: axisOptions(true)
                }
            },

            records.length > 0
        );
    }

    function renderSLA(stats) {
        const container = byId("slaPerformance");

        container.replaceChildren();

        const items = [
            {
                label: "First response compliance",
                value: stats.response_compliance,
                met: stats.response_met,
                evaluated: stats.response_evaluated,
                color: "blue"
            },
            {
                label: "Resolution compliance",
                value: stats.resolution_compliance,
                met: stats.resolution_met,
                evaluated: stats.resolution_evaluated,
                color: "green"
            },
            {
                label: "Overall compliance",
                value: stats.overall_compliance,
                met: stats.response_met + stats.resolution_met,
                evaluated:
                    stats.response_evaluated +
                    stats.resolution_evaluated,
                color: "purple"
            }
        ];

        items.forEach(item => {
            const section = element(
                "div",
                "report-compliance-item"
            );

            const heading = element(
                "div",
                "report-compliance-heading"
            );

            heading.append(
                element("span", "", item.label),

                element(
                    "strong",
                    "",
                    formatPercent(item.value)
                )
            );

            const bar = element(
                "div",
                "report-progress"
            );

            const fill = element(
                "div",
                `report-progress-fill ${item.color}`
            );

            const value = Math.max(
                0,
                Math.min(100, Number(item.value) || 0)
            );

            fill.style.width = `${value}%`;

            bar.setAttribute("role", "progressbar");
            bar.setAttribute("aria-label", item.label);
            bar.setAttribute("aria-valuemin", "0");
            bar.setAttribute("aria-valuemax", "100");

            if (item.value !== null) {
                bar.setAttribute("aria-valuenow", String(value));
            } else {
                bar.setAttribute("aria-valuetext", "Not evaluated");
            }

            bar.appendChild(fill);

            section.append(
                heading,
                bar,

                element(
                    "small",
                    "",
                    `${item.met} of ${item.evaluated} evaluated targets met`
                )
            );

            container.appendChild(section);
        });

        const alerts = element(
            "div",
            "report-sla-alerts"
        );

        [
            ["Overdue responses", stats.response_overdue],
            ["Overdue resolutions", stats.resolution_overdue],
            ["Responses at risk", stats.response_at_risk],
            ["Resolutions at risk", stats.resolution_at_risk]
        ].forEach(([label, value]) => {
            const card = element(
                "div",
                "report-sla-alert"
            );

            card.append(
                element("p", "", label),
                element("strong", "", formatNumber(value))
            );

            alerts.appendChild(card);
        });

        container.appendChild(alerts);
    }

    function renderTable(id, records, columns) {
        const table = byId(id);

        table.replaceChildren();

        if (!records.length) {
            const cell = table
                .insertRow()
                .insertCell();

            cell.colSpan = columns.length;
            cell.className = "report-table-empty";
            cell.textContent = "No records available.";

            return;
        }

        records.forEach(record => {
            const row = table.insertRow();

            columns.forEach(column => {
                const cell = row.insertCell();

                const value = record[column[0]];

                cell.textContent = column[1]
                    ? column[1](value)
                    : String(value ?? "N/A");
            });
        });
    }

    function renderDepartments(records) {
        renderTable(
            "departmentTable",
            records,
            [
                ["department_name"],
                ["total_tickets", formatNumber],
                ["active_tickets", formatNumber],
                ["completed_tickets", formatNumber],
                ["archived_tickets", formatNumber],
                ["resolution_rate", formatPercent],
                ["average_resolution_minutes", formatDuration]
            ]
        );
    }

    function renderTechnicians(records) {
        const rows = records.map(record => {
            const notes = [];

            if (record.technician_id !== null) {
                if (record.is_active === false) {
                    notes.push("Inactive");
                }

                if (
                    record.current_role &&
                    record.current_role !== "technician"
                ) {
                    notes.push(
                        formatLabel(record.current_role)
                    );
                }
            }

            return {
                ...record,

                display_name: notes.length
                    ? `${record.technician_name} (${notes.join(", ")})`
                    : record.technician_name
            };
        });

        renderTable(
            "technicianTable",
            rows,
            [
                ["display_name"],
                ["total_assigned", formatNumber],
                ["active_tickets", formatNumber],
                ["completed_tickets", formatNumber],
                ["resolution_rate", formatPercent],
                ["average_resolution_minutes", formatDuration],
                ["resolution_sla_compliance", formatPercent]
            ]
        );
    }

    function renderKnowledge(knowledge) {
        const stats = knowledge.stats;

        const cards = [
            [
                "Published Articles",
                formatNumber(stats.published_articles),
                "fa-solid fa-book-open",
                "purple",
                "Currently published"
            ],
            [
                "Draft Articles",
                formatNumber(stats.draft_articles),
                "fa-solid fa-file-pen",
                "orange",
                "Unpublished content"
            ],
            [
                "Lifetime Views",
                formatNumber(stats.total_views),
                "fa-solid fa-eye",
                "blue",
                "Published articles"
            ],
            [
                "Helpfulness",
                formatPercent(stats.overall_helpfulness),
                "fa-solid fa-thumbs-up",
                "green",
                `${formatNumber(stats.total_votes)} total votes`
            ]
        ];

        byId("knowledgeCards").replaceChildren(
            ...cards.map(card => createStatCard(...card))
        );

        renderTable(
            "knowledgeTable",
            knowledge.articles,
            [
                ["title"],
                ["category_name"],
                ["author_name"],
                ["views", formatNumber],
                ["helpful_votes", formatNumber],
                ["unhelpful_votes", formatNumber],
                ["helpful_percentage", formatPercent]
            ]
        );
    }

    function renderExportCards() {
        const container = byId("exportCards");

        container.replaceChildren();

        exportTypes.forEach(([type, title, description]) => {
            const card = element(
                "div",
                "report-export-card"
            );

            const iconBox = element(
                "div",
                "report-export-icon"
            );

            iconBox.appendChild(
                icon("fa-solid fa-file-csv")
            );

            const info = element(
                "div",
                "report-export-info"
            );

            info.append(
                element("h4", "", title),
                element("p", "", description)
            );

            const button = element(
                "button",
                "secondary-button",
                "Export"
            );

            button.type = "button";
            button.dataset.export = type;

            card.append(
                iconBox,
                info,
                button
            );

            container.appendChild(card);
        });
    }

    function renderReport(data) {
        byId("reportContent").hidden = false;

        renderSummary(
            data.summary,
            data.sla
        );

        renderTrends(data.trends);
        renderCategories(data.categories);
        renderPriorities(data.priorities);
        renderStatuses(data.statuses);

        renderDepartmentChart(data.departments);

        renderSLA(data.sla);
        renderDepartments(data.departments);
        renderTechnicians(data.technicians);
        renderKnowledge(data.knowledge);

        byId("selectedPeriod").textContent =
            `Reporting period: ${data.dateRange.start} to ${
                data.dateRange.end
            } · ${data.dateRange.days} calendar days · ${
                formatLabel(data.trends.grouping)
            } trends`;

        byId("lastUpdated").textContent =
            `Last updated: ${formatDate(data.generated_at)} (UAE)`;
    }

    async function loadReport(range) {
        if (window.currentUser?.role !== "admin") {
            return;
        }

        const token = ++reportGeneration;

        isLoading = true;

        showError("");

        byId("applyFilters").disabled = true;
        byId("refreshButton").disabled = true;
        byId("exportButton").disabled = true;

        byId("lastUpdated").textContent =
            "Generating reports...";

        try {
            const data = await request(
                `/api/reports/overview?${buildQuery(range)}`
            );

            if (token !== reportGeneration) return;

            renderReport(data);

            appliedRange = {
                start: data.dateRange.start,
                end: data.dateRange.end,
                group: data.trends.grouping
            };

        } catch (error) {
            if (token !== reportGeneration) return;

            showError(error.message);

            byId("lastUpdated").textContent =
                appliedRange
                    ? "Refresh failed — showing last successful report"
                    : "Unable to generate reports";

        } finally {
            if (token === reportGeneration) {
                isLoading = false;

                byId("applyFilters").disabled = false;
                byId("refreshButton").disabled = false;
                byId("exportButton").disabled = !appliedRange;
            }
        }
    }

    byId("periodPreset").addEventListener("change", event => {
        applyPreset(event.target.value);
    });

    ["startDate", "endDate"].forEach(id => {
        byId(id).addEventListener("change", () => {
            byId("periodPreset").value = "custom";
        });
    });

    byId("reportFilterForm").addEventListener(
        "submit",
        event => {
            event.preventDefault();

            if (isLoading) return;

            try {
                const range = getSelectedRange();

                loadReport(range);

            } catch (error) {
                showError(error.message);
            }
        }
    );

    byId("refreshButton").addEventListener(
        "click",
        () => {
            if (isLoading) return;

            try {
                loadReport(
                    appliedRange || getSelectedRange()
                );

            } catch (error) {
                showError(error.message);
            }
        }
    );

    const exportModal = byId("exportModal");

    function updateExportPreview() {
        const type = byId("exportType").value;

        byId("exportPeriod").textContent =
            type === "knowledge"
                ? "Lifetime Knowledge Base statistics"
                : `${appliedRange.start} to ${appliedRange.end}`;

        byId("exportError").textContent = "";
    }

    function openExport(type = "tickets") {
        if (
            !appliedRange ||
            isLoading ||
            isExporting ||
            exportModal.open
        ) {
            return;
        }

        if (!exportTypes.some(item => item[0] === type)) {
            type = "tickets";
        }

        byId("exportType").value = type;

        updateExportPreview();

        exportModal.showModal();
    }

    function closeExport() {
        if (isExporting) return;

        if (exportModal.open) {
            exportModal.close();
        }
    }

    byId("exportButton").addEventListener(
        "click",
        () => openExport()
    );

    document.addEventListener("click", event => {
        const button = event.target.closest("[data-export]");

        if (button) {
            openExport(button.dataset.export);
        }
    });

    byId("exportType").addEventListener(
        "change",
        updateExportPreview
    );

    byId("closeExport").addEventListener(
        "click",
        closeExport
    );

    byId("cancelExport").addEventListener(
        "click",
        closeExport
    );

    exportModal.addEventListener("cancel", event => {
        if (isExporting) {
            event.preventDefault();
        }
    });

    byId("exportForm").addEventListener(
        "submit",
        async event => {
            event.preventDefault();

            if (
                isExporting ||
                !appliedRange ||
                window.currentUser?.role !== "admin"
            ) {
                return;
            }

            const type = byId("exportType").value;
            const range = { ...appliedRange };

            if (!exportTypes.some(item => item[0] === type)) {
                return;
            }

            const button = byId("downloadCSV");
            const errorElement = byId("exportError");

            isExporting = true;

            button.disabled = true;
            button.textContent = "Generating...";
            errorElement.textContent = "";

            try {
                const query = type === "knowledge"
                    ? ""
                    : `?${buildQuery(range)}`;

                const response = await fetch(
                    `/api/reports/export/${type}${query}`,
                    {
                        cache: "no-store"
                    }
                );

                if (response.status === 401) {
                    window.location.replace("/login.html");
                    throw new Error("Your session has expired.");
                }

                if (!response.ok) {
                    const data = await response.json()
                        .catch(() => ({}));

                    throw new Error(
                        data.message || "Unable to export report."
                    );
                }

                const contentType =
                    response.headers.get("Content-Type") || "";

                if (!contentType.includes("text/csv")) {
                    throw new Error(
                        "The server did not return a CSV file."
                    );
                }

                const blob = await response.blob();

                const url = URL.createObjectURL(blob);

                const period = type === "knowledge"
                    ? `lifetime-${getToday()}`
                    : `${range.start}-to-${range.end}`;

                const link = document.createElement("a");

                link.href = url;
                link.download = `helpdesk-${type}-${period}.csv`;

                document.body.appendChild(link);

                link.click();
                link.remove();

                setTimeout(() => {
                    URL.revokeObjectURL(url);
                }, 1000);

                isExporting = false;

                closeExport();

                showToast("CSV report generated successfully.");

            } catch (error) {
                errorElement.textContent =
                    error.message;

            } finally {
                isExporting = false;

                button.disabled = false;

                button.replaceChildren(
                    icon("fa-solid fa-download"),
                    document.createTextNode(" Download CSV")
                );
            }
        }
    );

    async function initializePage() {
        const user = await window.helpdeskSession;

        if (!user) return;

        if (user.role !== "admin") {
            window.location.replace("/");
            return;
        }

        initializeMenu();

        byId("currentDate").textContent =
            new Date().toLocaleDateString("en-US", {
                timeZone: "Asia/Dubai",
                weekday: "long",
                month: "short",
                day: "numeric",
                year: "numeric"
            });

        applyPreset("30days");

        renderExportCards();

        await loadReport(
            getSelectedRange()
        );
    }

    initializePage().catch(error => {
        showError(error.message);
    });
})();