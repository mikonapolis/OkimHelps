
const byId = id => document.getElementById(id);

const menuToggle = byId("menuToggle");
const ticketModal = byId("ticketModal");
const ticketForm = byId("ticketForm");
const ticketTable = byId("ticketTable");
const ticketCategory = byId("ticketCategory");
const submitButton = byId("submitButton");
const formError = byId("formError");

const searchInput = byId("searchInput");
const statusFilter = byId("statusFilter");
const priorityFilter = byId("priorityFilter");
const categoryFilter = byId("categoryFilter");
const assignmentFilter = byId("assignmentFilter");
const sortFilter = byId("sortFilter");
const pageSize = byId("pageSize");

const previousPage = byId("previousPage");
const nextPage = byId("nextPage");
const pageNumbers = byId("pageNumbers");

const ticketAssignee = byId("ticketAssignee");
const assignmentFields = byId("assignmentFields");
const assignmentMessage = byId("assignmentMessage");
const saveAssignment = byId("saveAssignment");

const mobileView = window.matchMedia("(max-width: 900px)");

const urlParams = new URLSearchParams(
    window.location.search
);

let ticketScope = urlParams.get("scope") === "mine"
    ? "mine"
    : "all";

let toastTimer;
let searchTimer;

let isSaving = false;
let isAssigning = false;
let isOpening = false;
let isDeleting = false;

let currentPage = 1;
let totalPages = 1;
let latestRequest = 0;
let activeTicket = null;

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
        document.body.classList.remove(
            "sidebar-open"
        );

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

async function apiRequest(url, options = {}) {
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

        throw new Error(
            "Your session has expired."
        );
    }

    const data = await response.json();

    if (!response.ok || !data.success) {
        throw new Error(
            data.message || "Request failed."
        );
    }

    return data;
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

function formatLabel(value) {
    return String(value).replaceAll("_", " ");
}

function formatTicketId(id) {
    return `HD-${String(id).padStart(4, "0")}`;
}

function formatDate(value) {
    return new Date(value).toLocaleDateString(
        "en-US",
        {
            month: "short",
            day: "numeric",
            year: "numeric"
        }
    );
}

function getInitials(name) {
    return name.trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(word => word.charAt(0))
        .join("")
        .toUpperCase();
}

function createTag(value) {
    const tag = document.createElement("span");

    tag.className = `tag ${value}`;
    tag.textContent = formatLabel(value);

    return tag;
}

function createAssignee(ticket) {
    if (!ticket.assigned_to) {
        const tag = document.createElement("span");

        tag.className = "unassigned-tag";
        tag.textContent = "Unassigned";

        return tag;
    }

    const profile = document.createElement("div");
    const avatar = document.createElement("div");
    const name = document.createElement("span");

    profile.className = "assigned-user";
    avatar.className = "assignee-avatar";

    name.textContent =
        ticket.assigned_name || "Unknown user";

    avatar.textContent =
        getInitials(name.textContent);

    profile.append(avatar, name);

    return profile;
}

function showTableMessage(message) {
    ticketTable.replaceChildren();

    const cell = ticketTable
        .insertRow()
        .insertCell();

    cell.colSpan = 9;
    cell.className = "empty-state";
    cell.textContent = message;
}

function populateCategories(
    select,
    categories,
    placeholder
) {
    const previous = select.value;

    select.replaceChildren(
        new Option(placeholder, "")
    );

    categories.forEach(category => {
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

async function loadCategories() {
    const data = await apiRequest(
        "/api/tickets/categories"
    );

    populateCategories(
        ticketCategory,
        data.categories,
        "Select category"
    );

    populateCategories(
        categoryFilter,
        data.categories,
        "All categories"
    );
}

async function loadTechnicians(ticket) {
    const data = await apiRequest(
        "/api/tickets/technicians"
    );

    ticketAssignee.replaceChildren(
        new Option("Unassigned", "")
    );

    data.technicians.forEach(technician => {
        const label = technician.department_name
            ? `${technician.full_name} — ${technician.department_name}`
            : technician.full_name;

        ticketAssignee.appendChild(
            new Option(
                label,
                technician.user_id
            )
        );
    });

    if (
        ticket.assigned_to &&
        !data.technicians.some(
            technician =>
                technician.user_id === ticket.assigned_to
        )
    ) {
        const option = new Option(
            `${ticket.assigned_name || "Previous technician"} (Unavailable)`,
            ticket.assigned_to
        );

        option.disabled = true;

        ticketAssignee.appendChild(option);
    }

    ticketAssignee.value =
        ticket.assigned_to ?? "";
}

function createActionButton(
    iconClass,
    buttonClass,
    label,
    callback
) {
    const button = document.createElement("button");
    const icon = document.createElement("i");

    button.type = "button";
    button.className = `action-button ${buttonClass}`;
    button.title = label;

    button.setAttribute(
        "aria-label",
        label
    );

    icon.className = iconClass;

    button.appendChild(icon);

    button.addEventListener(
        "click",
        callback
    );

    return button;
}

function canEditTicket(ticket) {
    const user = window.currentUser;

    return Boolean(
        user &&
        !ticket.is_archived &&
        (
            user.role === "admin" ||
            (
                user.role === "technician" &&
                ticket.assigned_to === user.user_id &&
                ticket.status !== "closed"
            )
        )
    );
}

function renderTickets(tickets) {
    ticketTable.replaceChildren();

    if (!tickets.length) {
        showTableMessage(
            "No tickets match your search or filters."
        );

        return;
    }

    tickets.forEach(ticket => {
        const row = ticketTable.insertRow();

        const id = row.insertCell();

        id.textContent =
            formatTicketId(ticket.ticket_id);

        id.className = "ticket-id";

        const subject = row.insertCell();

        subject.textContent = ticket.title;
        subject.title = ticket.title;
        subject.className = "ticket-subject";

        row.insertCell().textContent =
            ticket.category_name;

        row.insertCell().textContent =
            ticket.requester_name;

        row.insertCell().appendChild(
            createAssignee(ticket)
        );

        row.insertCell().appendChild(
            createTag(ticket.priority)
        );

        row.insertCell().appendChild(
            createTag(ticket.status)
        );

        row.insertCell().textContent =
            formatDate(ticket.created_at);

        const group = document.createElement("div");

        group.className = "action-group";

        const editable = canEditTicket(ticket);

        const viewButton = createActionButton(
            editable
                ? "fa-solid fa-pen-to-square"
                : "fa-solid fa-eye",

            editable ? "edit" : "view",

            editable ? "Edit ticket" : "View ticket",

            () => openEditModal(ticket.ticket_id)
        );

        group.appendChild(viewButton);

        if (window.currentUser?.role === "admin") {
            const button = createActionButton(
                "fa-solid fa-box-archive",
                "archive",
                "Archive ticket",
                () => archiveTicket(ticket.ticket_id)
            );

            if (ticket.status !== "closed") {
                button.disabled = true;

                button.title =
                    "Close the ticket before archiving";
            }

            group.appendChild(button);
        }

        row.insertCell().appendChild(group);
    });
}

function buildQuery() {
    return new URLSearchParams({
        search: searchInput.value.trim(),
        status: statusFilter.value,
        priority: priorityFilter.value,
        category: categoryFilter.value,
        assignment: assignmentFilter.value,
        sort: sortFilter.value,
        scope: ticketScope,
        page: String(currentPage),
        limit: pageSize.value
    }).toString();
}

function updateFilterIndicator() {
    const n = [
        searchInput.value.trim(),
        statusFilter.value,
        priorityFilter.value,
        categoryFilter.value,
        assignmentFilter.value
    ].filter(Boolean).length;

    byId("filterIndicator").textContent = n
        ? `${n} active filter${n === 1 ? "" : "s"}`
        : "Showing all tickets in this workspace";
}

function createPageButton(page) {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "pagination-button";
    button.textContent = page;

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

function renderPagination(p) {
    currentPage = p.page;
    totalPages = p.totalPages;

    const start = p.total === 0
        ? 0
        : (currentPage - 1) * p.limit + 1;

    const end = Math.min(
        currentPage * p.limit,
        p.total
    );

    byId("paginationText").textContent =
        `Showing ${start}–${end} of ${p.total} tickets`;

    byId("ticketCount").textContent =
        `${p.total} support request${
            p.total === 1 ? "" : "s"
        }`;

    previousPage.disabled =
        !p.hasPreviousPage;

    nextPage.disabled =
        !p.hasNextPage;

    pageNumbers.replaceChildren();

    const pages = Array.from(
        new Set([
            1,
            totalPages,
            currentPage - 1,
            currentPage,
            currentPage + 1
        ])
    ).filter(
        n => n >= 1 && n <= totalPages
    ).sort(
        (a, b) => a - b
    );

    let last = 0;

    pages.forEach(page => {
        if (last && page - last > 1) {
            const element = document.createElement("span");

            element.className =
                "pagination-ellipsis";

            element.textContent = "…";

            pageNumbers.appendChild(element);
        }

        pageNumbers.appendChild(
            createPageButton(page)
        );

        last = page;
    });
}

async function loadTickets() {
    if (!await window.helpdeskSession) {
        return;
    }

    const requestId = ++latestRequest;

    try {
        const data = await apiRequest(
            `/api/tickets?${buildQuery()}`
        );

        if (requestId !== latestRequest) return;

        renderTickets(data.tickets);

        renderPagination(data.pagination);

        updateFilterIndicator();

    } catch (error) {
        if (requestId !== latestRequest) return;

        console.error(error);

        byId("ticketCount").textContent =
            "Unable to retrieve tickets";

        byId("paginationText").textContent =
            "Unable to load pagination";

        pageNumbers.replaceChildren();

        previousPage.disabled = true;
        nextPage.disabled = true;

        showTableMessage(
            "Unable to load tickets."
        );

        showToast(error.message, "error");
    }
}

function applyFilters() {
    clearTimeout(searchTimer);

    currentPage = 1;

    loadTickets();
}

function resetFilterValues() {
    searchInput.value = "";
    statusFilter.value = "";
    priorityFilter.value = "";
    categoryFilter.value = "";
    assignmentFilter.value = "";
    sortFilter.value = "newest";

    currentPage = 1;
}

searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);

    latestRequest++;

    searchTimer = setTimeout(
        applyFilters,
        350
    );
});

[
    statusFilter,
    priorityFilter,
    categoryFilter,
    assignmentFilter,
    sortFilter,
    pageSize
].forEach(element => {
    element.addEventListener(
        "change",
        applyFilters
    );
});

byId("resetFilters").addEventListener(
    "click",
    () => {
        resetFilterValues();

        pageSize.value = "10";

        applyFilters();
    }
);

previousPage.addEventListener("click", () => {
    if (currentPage > 1) {
        currentPage--;
        loadTickets();
    }
});

nextPage.addEventListener("click", () => {
    if (currentPage < totalPages) {
        currentPage++;
        loadTickets();
    }
});

function setFormReadOnly(readOnly) {
    [
        "ticketTitle",
        "ticketDescription",
        "ticketCategory",
        "ticketPriority",
        "ticketStatus",
        "ticketResolution"
    ].forEach(id => {
        byId(id).disabled = readOnly;
    });

    submitButton.hidden = readOnly;

    byId("cancelButton").textContent =
        readOnly ? "Close" : "Cancel";
}

function showAssignmentMessage(
    message,
    isError = false
) {
    assignmentMessage.textContent = message;

    assignmentMessage.className = isError
        ? "assignment-message error"
        : "assignment-message";
}

async function configureAssignment(ticket) {
    byId("assignedName").value =
        ticket.assigned_name || "Unassigned";

    assignmentFields.hidden = true;

    showAssignmentMessage("");

    if (
        window.currentUser?.role !== "admin" ||
        ticket.is_archived ||
        ["resolved", "closed"].includes(ticket.status)
    ) {
        return;
    }

    await loadTechnicians(ticket);

    assignmentFields.hidden = false;
}

async function openCreateModal() {
    const user = await window.helpdeskSession;

    if (
        !user ||
        isSaving ||
        isAssigning ||
        isOpening
    ) {
        return;
    }

    isOpening = true;

    try {
        await loadCategories();

        activeTicket = null;

        ticketForm.reset();

        setFormReadOnly(false);

        byId("ticketId").value = "";

        byId("ticketPriority").value =
            "medium";

        byId("modalTitle").textContent =
            "Create new ticket";

        byId("modalSubtitle").textContent =
            "Submit a new IT support request.";

        byId("editFields").hidden = true;

        assignmentFields.hidden = true;

        showAssignmentMessage("");

        submitButton.textContent =
            "Create Ticket";

        formError.textContent = "";

        if (!ticketModal.open) {
            ticketModal.showModal();
        }

    } catch (error) {
        showToast(error.message, "error");

    } finally {
        isOpening = false;
    }
}

async function openEditModal(id) {
    const user = await window.helpdeskSession;

    if (
        !user ||
        isSaving ||
        isAssigning ||
        isOpening
    ) {
        return;
    }

    isOpening = true;

    try {
        await loadCategories();

        const data = await apiRequest(
            `/api/tickets/${id}`
        );

        const ticket = data.ticket;

        activeTicket = ticket;

        const editable = canEditTicket(ticket);

        ticketForm.reset();

        setFormReadOnly(!editable);

        byId("ticketId").value =
            ticket.ticket_id;

        byId("ticketTitle").value =
            ticket.title;

        byId("ticketDescription").value =
            ticket.description;

        ticketCategory.value =
            ticket.category_id;

        byId("ticketPriority").value =
            ticket.priority;

        byId("ticketStatus").value =
            ticket.status;

        document.querySelector(
            '#ticketStatus option[value="closed"]'
        ).disabled = user.role !== "admin";

        byId("ticketResolution").value =
            ticket.resolution || "";

        byId("modalTitle").textContent =
            `${editable ? "Edit" : "View"} ${
                formatTicketId(ticket.ticket_id)
            }`;

        byId("modalSubtitle").textContent =
            editable
                ? "View and update ticket information."
                : "View support request details.";

        byId("editFields").hidden = false;

        submitButton.textContent =
            "Save Changes";

        formError.textContent = "";

        try {
            await configureAssignment(ticket);

        } catch (error) {
            showToast(error.message, "error");
        }

        if (!ticketModal.open) {
            ticketModal.showModal();
        }

    } catch (error) {
        showToast(error.message, "error");

    } finally {
        isOpening = false;
    }
}

function closeModal() {
    if (isSaving || isAssigning) return;

    ticketModal.close();

    ticketForm.reset();

    activeTicket = null;

    formError.textContent = "";

    showAssignmentMessage("");

    setFormReadOnly(false);
}

saveAssignment.addEventListener(
    "click",
    async () => {
        if (
            isAssigning ||
            isSaving ||
            !activeTicket ||
            window.currentUser?.role !== "admin"
        ) {
            return;
        }

        const id = activeTicket.ticket_id;

        const assignedTo = ticketAssignee.value
            ? Number(ticketAssignee.value)
            : null;

        if (
            ticketAssignee.selectedOptions[0]?.disabled
        ) {
            showAssignmentMessage(
                "Select an available technician.",
                true
            );

            return;
        }

        isAssigning = true;

        saveAssignment.disabled = true;
        submitButton.disabled = true;

        showAssignmentMessage("");

        try {
            const data = await apiRequest(
                `/api/tickets/${id}/assign`,
                {
                    method: "PATCH",

                    body: JSON.stringify({
                        assigned_to: assignedTo
                    })
                }
            );

            showToast(data.message);

            try {
                const updated = await apiRequest(
                    `/api/tickets/${id}`
                );

                activeTicket = updated.ticket;

                await configureAssignment(
                    activeTicket
                );

                showAssignmentMessage(data.message);

            } catch (error) {
                assignmentFields.hidden = true;

                byId("assignedName").value =
                    "Assignment saved — reopen ticket to refresh";

                showToast(
                    "Assignment saved. Reopen the ticket to refresh its details."
                );
            }

            await loadTickets();

        } catch (error) {
            showAssignmentMessage(
                error.message,
                true
            );

        } finally {
            isAssigning = false;

            saveAssignment.disabled = false;
            submitButton.disabled = false;
        }
    }
);

ticketForm.addEventListener(
    "submit",
    async event => {
        event.preventDefault();

        if (
            submitButton.hidden ||
            isSaving ||
            isAssigning ||
            !window.currentUser
        ) {
            return;
        }

        const id = byId("ticketId").value;

        const payload = {
            title: byId("ticketTitle")
                .value.trim(),

            description: byId("ticketDescription")
                .value.trim(),

            category_id: Number(
                ticketCategory.value
            ),

            priority: byId("ticketPriority").value
        };

        if (id) {
            payload.status =
                byId("ticketStatus").value;

            payload.resolution =
                byId("ticketResolution")
                    .value.trim();
        }

        const originalText =
            submitButton.textContent;

        isSaving = true;

        submitButton.disabled = true;
        saveAssignment.disabled = true;

        submitButton.textContent = "Saving...";

        formError.textContent = "";

        try {
            const data = await apiRequest(
                id
                    ? `/api/tickets/${id}`
                    : "/api/tickets",
                {
                    method: id ? "PUT" : "POST",

                    body: JSON.stringify(payload)
                }
            );

            isSaving = false;

            closeModal();

            showToast(data.message);

            if (
                !id &&
                ticketScope === "mine" &&
                window.currentUser.role === "technician"
            ) {
                window.location.replace(
                    "/tickets.html"
                );

                return;
            }

            if (!id) {
                resetFilterValues();
            }

            await loadTickets();

        } catch (error) {
            formError.textContent =
                error.message;

        } finally {
            isSaving = false;

            submitButton.disabled = false;
            saveAssignment.disabled = false;

            submitButton.textContent =
                originalText;
        }
    }
);

async function archiveTicket(id) {
    if (
        isDeleting ||
        window.currentUser?.role !== "admin"
    ) {
        return;
    }

    const confirmed = window.confirm(
        `Archive ${formatTicketId(id)}? You can restore this ticket later.`
    );

    if (!confirmed) return;

    isDeleting = true;

    try {
        const data = await apiRequest(
            `/api/tickets/${id}/archive`,
            {
                method: "PATCH",

                body: JSON.stringify({})
            }
        );

        showToast(data.message);

        await loadTickets();

    } catch (error) {
        showToast(error.message, "error");

    } finally {
        isDeleting = false;
    }
}

function configurePage(user) {
    if (user.role === "employee") {
        ticketScope = "mine";
    }

    let title = "All tickets";

    let breadcrumb = "All Tickets";

    let description =
        "Manage and track IT support requests.";

    if (ticketScope === "mine") {
        title = "My tickets";

        breadcrumb = "My Tickets";

        description = user.role === "technician"
            ? "View and manage support requests assigned to you."
            : "Track the support requests you submitted.";

    } else if (user.role === "technician") {
        title = "Accessible tickets";

        breadcrumb = "Accessible Tickets";

        description =
            "View your submitted and assigned support requests.";
    }

    byId("pageTitle").textContent = title;

    byId("pageBreadcrumb").textContent =
        `Workspace / ${breadcrumb}`;

    byId("pageDescription").textContent =
        description;

    document.title =
        `HelpDesk Pro | ${breadcrumb}`;

    document.querySelectorAll(
        ".navigation .nav-link"
    ).forEach(link => {
        link.classList.remove("active");
    });

    const activeLink = ticketScope === "mine"
        ? 'a.nav-link[href="/tickets.html?scope=mine"]'
        : 'a.nav-link[href="/tickets.html"]';

    document.querySelector(activeLink)
        ?.classList.add("active");
}

byId("newTicketButton").addEventListener(
    "click",
    openCreateModal
);

byId("closeModal").addEventListener(
    "click",
    closeModal
);

byId("cancelButton").addEventListener(
    "click",
    closeModal
);

byId("refreshButton").addEventListener(
    "click",
    loadTickets
);

ticketModal.addEventListener("cancel", event => {
    if (isSaving || isAssigning) {
        event.preventDefault();
    }
});

async function initializePage() {
    const user = await window.helpdeskSession;

    if (!user) return;

    configurePage(user);

    try {
        await loadCategories();

    } catch (error) {
        showToast(error.message, "error");
    }

    await loadTickets();

    if (urlParams.get("action") === "new") {
        await openCreateModal();

        urlParams.delete("action");

        const query = urlParams.toString();

        window.history.replaceState(
            {},
            "",
            query
                ? `/tickets.html?${query}`
                : "/tickets.html"
        );
    }
}

initializePage();
