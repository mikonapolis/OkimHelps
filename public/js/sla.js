(() => {
    const byId = id => document.getElementById(id);

    const {
        element,
        request,
        formatDuration,
        formatPercentage,
        formatDate,
        formatLabel,
        formatTicketId,
        createDeadlineCell,
        renderTicketDetails,
        fetchTicket
    } = window.HelpdeskSLA;

    const menuToggle = byId("menuToggle");
    const mobileView = window.matchMedia("(max-width: 900px)");

    const policyModal = byId("policyModal");
    const detailModal = byId("slaDetailModal");

    const searchInput = byId("searchInput");
    const policyTable = byId("policyTable");
    const ticketTable = byId("slaTicketTable");
    const priorityTable = byId("priorityTable");

    const filterIds = [
        "scopeFilter",
        "priorityFilter",
        "statusFilter",
        "categoryFilter",
        "responseFilter",
        "resolutionFilter",
        "sortFilter",
        "pageSize"
    ];

    let policies = [];
    let canEditPolicies = false;
    let activeDetailId = null;

    let currentPage = 1;
    let totalPages = 1;

    let searchTimer;
    let toastTimer;

    let summaryGeneration = 0;
    let ticketsGeneration = 0;
    let detailGeneration = 0;
    let policyGeneration = 0;

    let isSaving = false;
    let isRefreshing = false;
    let isOpening = false;

    function updateMenuState() {
        const expanded = mobileView.matches
            ? document.body.classList.contains("sidebar-open")
            : !document.body.classList.contains("sidebar-collapsed");

        menuToggle.setAttribute(
            "aria-expanded",
            String(expanded)
        );
    }

    menuToggle.addEventListener("click", () => {
        document.body.classList.toggle(
            mobileView.matches
                ? "sidebar-open"
                : "sidebar-collapsed"
        );

        updateMenuState();
    });

    mobileView.addEventListener("change", () => {
        document.body.classList.remove(
            "sidebar-open",
            "sidebar-collapsed"
        );

        updateMenuState();
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            document.body.classList.remove("sidebar-open");
            updateMenuState();
        }
    });

    updateMenuState();

    byId("currentDate").textContent =
        new Date().toLocaleDateString("en-US", {
            weekday: "long",
            month: "short",
            day: "numeric",
            year: "numeric"
        });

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

    function showPageError(message) {
        const error = byId("slaPageError");

        error.textContent = message;
        error.hidden = !message;
    }

    function showTableMessage(table, columns, message) {
        table.replaceChildren();

        const row = table.insertRow();
        const cell = row.insertCell();

        cell.colSpan = columns;
        cell.className = "empty-state";
        cell.textContent = message;
    }

    function createTag(value) {
        return element(
            "span",
            `tag ${value}`,
            formatLabel(value)
        );
    }

    function createActionButton(iconClass, label, callback) {
        const button = element(
            "button",
            "action-button edit"
        );

        button.type = "button";
        button.title = label;

        button.setAttribute(
            "aria-label",
            label
        );

        button.appendChild(
            element("i", iconClass)
        );

        button.addEventListener(
            "click",
            callback
        );

        return button;
    }

    async function loadCategories() {
        const data = await request(
            "/api/tickets/categories"
        );

        const select = byId("categoryFilter");
        const previous = select.value;

        select.replaceChildren(
            new Option("All categories", "")
        );

        data.categories.forEach(category => {
            select.appendChild(
                new Option(
                    category.category_name,
                    category.category_id
                )
            );
        });

        select.value = Array.from(select.options)
            .some(option => option.value === previous)
                ? previous
                : "";
    }

    function renderPolicies() {
        policyTable.replaceChildren();

        byId("policyActionsHeader").hidden =
            !canEditPolicies;

        if (!policies.length) {
            showTableMessage(
                policyTable,
                canEditPolicies ? 6 : 5,
                "No SLA policies are available."
            );

            return;
        }

        policies.forEach(policy => {
            const row = policyTable.insertRow();

            row.insertCell().appendChild(
                createTag(policy.priority)
            );

            row.insertCell().textContent =
                formatDuration(policy.response_minutes);

            row.insertCell().textContent =
                formatDuration(policy.resolution_minutes);

            row.insertCell().textContent =
                formatDate(policy.updated_at);

            row.insertCell().textContent =
                policy.updated_by_name || "System";

            if (canEditPolicies) {
                row.insertCell().appendChild(
                    createActionButton(
                        "fa-solid fa-pen-to-square",
                        `Edit ${policy.priority} SLA policy`,
                        () => openPolicy(policy.priority)
                    )
                );
            }
        });
    }

    async function loadPolicies() {
        const token = ++policyGeneration;

        try {
            const data = await request(
                "/api/sla/policies"
            );

            if (token !== policyGeneration) return;

            policies = data.policies;

            canEditPolicies =
                data.can_edit === true &&
                window.currentUser?.role === "admin";

            renderPolicies();

        } catch (error) {
            if (token !== policyGeneration) return;

            policies = [];
            canEditPolicies = false;

            byId("policyActionsHeader").hidden = true;

            showTableMessage(
                policyTable,
                5,
                error.message
            );

            throw error;
        }
    }

    function updateComplianceBar(id, value) {
        const percent =
            value === null ||
            value === undefined
                ? 0
                : Math.max(
                    0,
                    Math.min(
                        100,
                        Number(value) || 0
                    )
                );

        const bar = byId(id);

        bar.style.width = `${percent}%`;
    }

    function renderSummary(stats) {
        byId("overallCompliance").textContent =
            formatPercentage(stats.overall_compliance);

        byId("withinSLA").textContent =
            stats.within_sla;

        byId("atRisk").textContent =
            stats.at_risk;

        byId("breached").textContent =
            stats.breached;

        byId("responseCompliance").textContent =
            formatPercentage(stats.response_compliance);

        byId("resolutionCompliance").textContent =
            formatPercentage(stats.resolution_compliance);

        updateComplianceBar(
            "responseComplianceBar",
            stats.response_compliance
        );

        updateComplianceBar(
            "resolutionComplianceBar",
            stats.resolution_compliance
        );

        byId("responseComplianceInfo").textContent =
            `${stats.response_met} of ${
                stats.response_evaluated
            } evaluated targets met`;

        byId("resolutionComplianceInfo").textContent =
            `${stats.resolution_met} of ${
                stats.resolution_evaluated
            } evaluated targets met`;

        byId("activeTickets").textContent =
            stats.active_tickets;

        byId("averageResponse").textContent =
            formatDuration(stats.average_response_minutes);

        byId("averageResolution").textContent =
            formatDuration(stats.average_resolution_minutes);

        byId("responseAtRisk").textContent =
            stats.response_at_risk;

        byId("responseOverdue").textContent =
            stats.response_overdue;
    }

    function renderPriorityBreakdown(records) {
        priorityTable.replaceChildren();

        const priorities = [
            "critical",
            "high",
            "medium",
            "low"
        ];

        priorities.forEach(priority => {
            const data = records.find(
                item => item.priority === priority
            ) || {};

            const row = priorityTable.insertRow();

            row.insertCell().appendChild(
                createTag(priority)
            );

            [
                "total_tickets",
                "within_sla",
                "at_risk",
                "breached",
                "resolved_on_time",
                "resolved_late"
            ].forEach(key => {
                row.insertCell().textContent =
                    data[key] ?? 0;
            });
        });
    }

    async function loadSummary() {
        const token = ++summaryGeneration;

        try {
            const data = await request(
                "/api/sla/summary"
            );

            if (token !== summaryGeneration) return;

            renderSummary(data.stats);

            renderPriorityBreakdown(
                data.byPriority
            );

            byId("lastUpdated").textContent =
                `Last updated: ${
                    formatDate(data.generated_at)
                }`;

        } catch (error) {
            if (token !== summaryGeneration) return;

            byId("lastUpdated").textContent =
                "Summary refresh failed";

            throw error;
        }
    }

    function buildQuery() {
        return new URLSearchParams({
            search: searchInput.value.trim(),
            scope: byId("scopeFilter").value,
            priority: byId("priorityFilter").value,
            status: byId("statusFilter").value,
            category: byId("categoryFilter").value,
            response: byId("responseFilter").value,
            resolution: byId("resolutionFilter").value,
            sort: byId("sortFilter").value,
            page: String(currentPage),
            limit: byId("pageSize").value
        }).toString();
    }

    function renderTickets(tickets) {
        ticketTable.replaceChildren();

        if (!tickets.length) {
            showTableMessage(
                ticketTable,
                8,
                "No tickets match your search or filters."
            );

            return;
        }

        tickets.forEach(ticket => {
            const row = ticketTable.insertRow();

            const id = row.insertCell();

            id.className = "ticket-id";

            id.textContent =
                formatTicketId(ticket.ticket_id);

            const subject = row.insertCell();

            subject.className = "sla-subject";
            subject.textContent = ticket.title;
            subject.title = ticket.title;

            row.insertCell().appendChild(
                createTag(ticket.priority)
            );

            row.insertCell().textContent =
                ticket.assigned_name || "Unassigned";

            row.insertCell().appendChild(
                createTag(ticket.status)
            );

            row.insertCell().appendChild(
                createDeadlineCell(
                    ticket,
                    "response"
                )
            );

            row.insertCell().appendChild(
                createDeadlineCell(
                    ticket,
                    "resolution"
                )
            );

            row.insertCell().appendChild(
                createActionButton(
                    "fa-solid fa-eye",
                    "View ticket SLA",
                    () => openDetail(ticket.ticket_id)
                )
            );
        });
    }

    function createPageButton(page) {
        const button = element(
            "button",
            "pagination-button",
            page
        );

        button.type = "button";

        button.setAttribute(
            "aria-label",
            `Go to page ${page}`
        );

        if (page === currentPage) {
            button.classList.add("active");

            button.setAttribute(
                "aria-current",
                "page"
            );
        }

        button.addEventListener("click", () => {
            currentPage = page;
            loadTickets();
        });

        return button;
    }

    function renderPagination(pagination) {
        currentPage = pagination.page;
        totalPages = pagination.totalPages;

        const start = pagination.total === 0
            ? 0
            : (currentPage - 1) * pagination.limit + 1;

        const end = Math.min(
            currentPage * pagination.limit,
            pagination.total
        );

        byId("ticketCount").textContent =
            `${pagination.total} ticket${
                pagination.total === 1 ? "" : "s"
            } found`;

        byId("paginationText").textContent =
            `Showing ${start}–${end} of ${
                pagination.total
            } tickets`;

        byId("previousPage").disabled =
            !pagination.hasPreviousPage;

        byId("nextPage").disabled =
            !pagination.hasNextPage;

        const numbers = byId("pageNumbers");

        numbers.replaceChildren();

        const pages = Array.from(
            new Set([
                1,
                currentPage - 1,
                currentPage,
                currentPage + 1,
                totalPages
            ])
        ).filter(
            page => page >= 1 && page <= totalPages
        ).sort(
            (a, b) => a - b
        );

        let last = 0;

        pages.forEach(page => {
            if (last && page - last > 1) {
                numbers.appendChild(
                    element(
                        "span",
                        "pagination-ellipsis",
                        "…"
                    )
                );
            }

            numbers.appendChild(
                createPageButton(page)
            );

            last = page;
        });
    }

    function updateFilterIndicator() {
        const scope = byId("scopeFilter").value;

        const count = [
            searchInput.value.trim(),
            byId("priorityFilter").value,
            byId("statusFilter").value,
            byId("categoryFilter").value,
            byId("responseFilter").value,
            byId("resolutionFilter").value
        ].filter(Boolean).length;

        byId("filterIndicator").textContent =
            `Showing ${scope} tickets${
                count
                    ? ` · ${count} active filter${
                        count === 1 ? "" : "s"
                    }`
                    : ""
            }`;
    }

    async function loadTickets() {
        if (!window.currentUser) return;

        const token = ++ticketsGeneration;

        try {
            const data = await request(
                `/api/sla/tickets?${buildQuery()}`
            );

            if (token !== ticketsGeneration) return;

            renderTickets(data.tickets);

            renderPagination(data.pagination);

            updateFilterIndicator();

        } catch (error) {
            if (token !== ticketsGeneration) return;

            showTableMessage(
                ticketTable,
                8,
                error.message
            );

            byId("ticketCount").textContent =
                "Unable to retrieve tickets";

            byId("paginationText").textContent =
                "Pagination unavailable";

            byId("previousPage").disabled = true;
            byId("nextPage").disabled = true;

            byId("pageNumbers").replaceChildren();

            showToast(error.message, "error");
        }
    }

    function applyFilters() {
        clearTimeout(searchTimer);

        currentPage = 1;

        loadTickets();
    }

    searchInput.addEventListener("input", () => {
        clearTimeout(searchTimer);

        ticketsGeneration++;

        searchTimer = setTimeout(
            applyFilters,
            350
        );
    });

    filterIds.forEach(id => {
        byId(id).addEventListener(
            "change",
            applyFilters
        );
    });

    byId("resetFilters").addEventListener("click", () => {
        searchInput.value = "";

        byId("scopeFilter").value = "active";
        byId("priorityFilter").value = "";
        byId("statusFilter").value = "";
        byId("categoryFilter").value = "";
        byId("responseFilter").value = "";
        byId("resolutionFilter").value = "";
        byId("sortFilter").value = "deadline";
        byId("pageSize").value = "10";

        applyFilters();
    });

    byId("previousPage").addEventListener("click", () => {
        if (currentPage > 1) {
            currentPage--;
            loadTickets();
        }
    });

    byId("nextPage").addEventListener("click", () => {
        if (currentPage < totalPages) {
            currentPage++;
            loadTickets();
        }
    });

    function updatePolicyPreviews() {
        const response = byId("responseMinutes").value;
        const resolution = byId("resolutionMinutes").value;

        byId("responsePreview").textContent =
            formatDuration(response);

        byId("resolutionPreview").textContent =
            formatDuration(resolution);
    }

    byId("responseMinutes").addEventListener(
        "input",
        updatePolicyPreviews
    );

    byId("resolutionMinutes").addEventListener(
        "input",
        updatePolicyPreviews
    );

    function openPolicy(priority) {
        if (
            !canEditPolicies ||
            isSaving ||
            policyModal.open ||
            detailModal.open
        ) {
            return;
        }

        const policy = policies.find(
            item => item.priority === priority
        );

        if (!policy) return;

        byId("policyForm").reset();

        byId("policyPriority").value =
            policy.priority;

        byId("policyModalTitle").textContent =
            `Edit ${formatLabel(policy.priority)} SLA policy`;

        byId("responseMinutes").value =
            policy.response_minutes;

        byId("resolutionMinutes").value =
            policy.resolution_minutes;

        byId("policyError").textContent = "";

        updatePolicyPreviews();

        policyModal.showModal();
    }

    function closePolicy() {
        if (isSaving) return;

        if (policyModal.open) {
            policyModal.close();
        }

        byId("policyForm").reset();

        byId("policyError").textContent = "";
    }

    byId("closePolicy").addEventListener(
        "click",
        closePolicy
    );

    byId("cancelPolicy").addEventListener(
        "click",
        closePolicy
    );

    policyModal.addEventListener("cancel", event => {
        if (isSaving) {
            event.preventDefault();
        }
    });

    byId("policyForm").addEventListener(
        "submit",
        async event => {
            event.preventDefault();

            if (!canEditPolicies || isSaving) return;

            const priority = byId("policyPriority").value;

            const response = Number(
                byId("responseMinutes").value
            );

            const resolution = Number(
                byId("resolutionMinutes").value
            );

            const error = byId("policyError");
            const button = byId("savePolicy");

            error.textContent = "";

            if (
                !Number.isInteger(response) ||
                response < 1 ||
                response > 525600
            ) {
                error.textContent =
                    "Enter a valid first response target.";

                return;
            }

            if (
                !Number.isInteger(resolution) ||
                resolution < response ||
                resolution > 525600
            ) {
                error.textContent =
                    "Resolution must be at least the response target.";

                return;
            }

            isSaving = true;

            button.disabled = true;
            button.textContent = "Saving...";

            try {
                const data = await request(
                    `/api/sla/policies/${priority}`,
                    {
                        method: "PUT",
                        body: JSON.stringify({
                            response_minutes: response,
                            resolution_minutes: resolution
                        })
                    }
                );

                isSaving = false;

                closePolicy();

                showToast(data.message);

                try {
                    await loadPolicies();
                } catch (refreshError) {
                    showToast(
                        "Policy saved. Refresh the page to retrieve the latest policies.",
                        "error"
                    );
                }

            } catch (requestError) {
                error.textContent =
                    requestError.message;

            } finally {
                isSaving = false;

                button.disabled = false;
                button.textContent = "Save Policy";
            }
        }
    );

    async function openDetail(id) {
        if (
            isOpening ||
            detailModal.open ||
            policyModal.open
        ) {
            return;
        }

        isOpening = true;

        activeDetailId = id;

        byId("slaDetailTitle").textContent =
            `${formatTicketId(id)} · SLA details`;

        byId("slaDetailContent").replaceChildren(
            element(
                "p",
                "sla-time-label",
                "Loading SLA information..."
            )
        );

        try {
            detailModal.showModal();

            await refreshDetail();

        } finally {
            isOpening = false;
        }
    }

    async function refreshDetail() {
        if (!detailModal.open || !activeDetailId) {
            return;
        }

        const id = activeDetailId;
        const token = ++detailGeneration;

        try {
            const ticket = await fetchTicket(id);

            if (
                token !== detailGeneration ||
                !detailModal.open ||
                activeDetailId !== id
            ) {
                return;
            }

            renderTicketDetails(
                byId("slaDetailContent"),
                ticket
            );

        } catch (error) {
            if (
                token === detailGeneration &&
                detailModal.open &&
                activeDetailId === id
            ) {
                byId("slaDetailContent").replaceChildren(
                    element(
                        "p",
                        "sla-message error",
                        error.message
                    )
                );
            }
        }
    }

    function closeDetail() {
        if (detailModal.open) {
            detailModal.close();
        }
    }

    byId("closeDetail").addEventListener(
        "click",
        closeDetail
    );

    byId("closeDetailFooter").addEventListener(
        "click",
        closeDetail
    );

    detailModal.addEventListener("close", () => {
        if (!detailModal.open) {
            detailGeneration++;
            activeDetailId = null;

            byId("slaDetailContent").replaceChildren();
        }
    });

    async function refreshWorkspace() {
        if (isRefreshing || !window.currentUser) {
            return;
        }

        isRefreshing = true;

        byId("refreshButton").disabled = true;

        showPageError("");

        try {
            const operations = [
                loadSummary(),
                loadTickets()
            ];

            if (!policyModal.open && !isSaving) {
                operations.push(
                    loadPolicies()
                );
            }

            if (detailModal.open) {
                operations.push(
                    refreshDetail()
                );
            }

            const results = await Promise.allSettled(
                operations
            );

            const errors = results
                .filter(
                    result => result.status === "rejected"
                )
                .map(
                    result => result.reason?.message ||
                        "Unable to refresh SLA data."
                );

            if (errors.length) {
                showPageError(errors.join(" "));
            }

        } finally {
            isRefreshing = false;

            byId("refreshButton").disabled = false;
        }
    }

    byId("refreshButton").addEventListener(
        "click",
        refreshWorkspace
    );

    async function initializePage() {
        const user = await window.helpdeskSession;

        if (!user) return;

        const descriptions = {
            admin:
                "Monitor service targets across all non-archived support requests.",

            technician:
                "Monitor SLA deadlines for your assigned and submitted tickets.",

            employee:
                "Track response and resolution targets for your support requests."
        };

        byId("scopeDescription").textContent =
            descriptions[user.role] ||
            "Monitor accessible support requests.";

        showTableMessage(
            ticketTable,
            8,
            "Loading SLA tickets..."
        );

        showTableMessage(
            policyTable,
            5,
            "Loading policies..."
        );

        try {
            await loadCategories();

        } catch (error) {
            showToast(error.message, "error");
        }

        await refreshWorkspace();

        window.setInterval(() => {
            if (!document.hidden) {
                refreshWorkspace();
            }
        }, 60000);
    }

    initializePage().catch(error => {
        showPageError(error.message);
    });
})();