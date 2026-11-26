
const byId = id => document.getElementById(id);

const archiveTable = byId("archiveTable");
const archiveModal = byId("archiveModal");
const searchInput = byId("searchInput");
const priorityFilter = byId("priorityFilter");
const categoryFilter = byId("categoryFilter");
const sortFilter = byId("sortFilter");
const menuToggle = byId("menuToggle");

const mobileView = window.matchMedia("(max-width: 900px)");

let archivedTickets = [];
let activeTicket = null;
let isRestoring = false;
let isOpening = false;
let toastTimer;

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

        throw new Error("Your session has expired.");
    }

    if (response.status === 403) {
        window.location.replace("/");

        throw new Error("Access denied.");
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

function formatTicketId(id) {
    return `HD-${String(id).padStart(4, "0")}`;
}

function formatLabel(value) {
    return String(value || "Not available")
        .replaceAll("_", " ")
        .replace(/\b\w/g, letter =>
            letter.toUpperCase()
        );
}

function formatDate(value) {
    if (!value) return "Not available";

    return new Date(value).toLocaleString(
        "en-US",
        {
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit"
        }
    );
}

function createTag(value) {
    const tag = document.createElement("span");

    tag.className = `tag ${value}`;

    tag.textContent = formatLabel(value);

    return tag;
}

function showTableMessage(message) {
    archiveTable.replaceChildren();

    const cell = archiveTable
        .insertRow()
        .insertCell();

    cell.colSpan = 8;
    cell.className = "empty-state";
    cell.textContent = message;
}

function updateStats(stats) {
    byId("totalArchived").textContent =
        stats.total_archived;

    byId("archivedThisMonth").textContent =
        stats.archived_this_month;

    byId("totalRestored").textContent =
        stats.total_restored;
}

function populateCategories() {
    const previous = categoryFilter.value;

    const categories = Array.from(
        new Set(
            archivedTickets.map(
                ticket => ticket.category_name
            )
        )
    ).sort();

    categoryFilter.replaceChildren(
        new Option("All categories", "")
    );

    categories.forEach(category => {
        categoryFilter.appendChild(
            new Option(category, category)
        );
    });

    categoryFilter.value =
        categories.includes(previous)
            ? previous
            : "";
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
    button.className =
        `action-button ${buttonClass}`;

    button.title = label;

    button.setAttribute("aria-label", label);

    icon.className = iconClass;

    button.appendChild(icon);

    button.addEventListener("click", callback);

    return button;
}

function renderTickets(records) {
    archiveTable.replaceChildren();

    byId("archiveCount").textContent =
        `${records.length} of ${
            archivedTickets.length
        } archived tickets`;

    if (!records.length) {
        showTableMessage(
            "No archived tickets match your search."
        );

        return;
    }

    records.forEach(ticket => {
        const row = archiveTable.insertRow();

        const id = row.insertCell();

        id.className = "ticket-id";

        id.textContent =
            formatTicketId(ticket.ticket_id);

        const subject = row.insertCell();

        subject.className = "ticket-subject";
        subject.textContent = ticket.title;
        subject.title = ticket.title;

        row.insertCell().textContent =
            ticket.category_name;

        row.insertCell().textContent =
            ticket.requester_name;

        row.insertCell().appendChild(
            createTag(ticket.priority)
        );

        row.insertCell().textContent =
            ticket.archived_by_name || "Unknown user";

        row.insertCell().textContent =
            formatDate(ticket.archived_at);

        const actions = document.createElement("div");

        actions.className = "action-group";

        actions.append(
            createActionButton(
                "fa-solid fa-eye",
                "view",
                "View archived ticket",
                () => openDetails(ticket.ticket_id)
            ),

            createActionButton(
                "fa-solid fa-box-open",
                "restore",
                "Restore ticket",
                () => restoreTicket(ticket.ticket_id)
            )
        );

        row.insertCell().appendChild(actions);
    });
}

function applyFilters() {
    const search = searchInput.value
        .trim()
        .toLowerCase();

    const priority = priorityFilter.value;

    const category = categoryFilter.value;

    const records = archivedTickets.filter(ticket => {
        const searchText = [
            formatTicketId(ticket.ticket_id),
            ticket.title,
            ticket.category_name,
            ticket.requester_name,
            ticket.assigned_name,
            ticket.archived_by_name
        ].join(" ").toLowerCase();

        return (
            searchText.includes(search) &&
            (!priority || ticket.priority === priority) &&
            (!category || ticket.category_name === category)
        );
    });

    const ranks = {
        critical: 4,
        high: 3,
        medium: 2,
        low: 1
    };

    switch (sortFilter.value) {
        case "oldest":
            records.sort(
                (a, b) =>
                    new Date(a.archived_at) -
                    new Date(b.archived_at)
            );
            break;

        case "priority":
            records.sort(
                (a, b) =>
                    ranks[b.priority] -
                    ranks[a.priority]
            );
            break;

        case "title":
            records.sort(
                (a, b) =>
                    a.title.localeCompare(b.title)
            );
            break;

        default:
            records.sort(
                (a, b) =>
                    new Date(b.archived_at) -
                    new Date(a.archived_at)
            );
    }

    renderTickets(records);
}

async function loadArchivedTickets() {
    try {
        const data = await apiRequest(
            "/api/tickets/archived"
        );

        archivedTickets = data.tickets;

        updateStats(data.stats);
        populateCategories();
        applyFilters();

    } catch (error) {
        archivedTickets = [];

        updateStats({
            total_archived: "—",
            archived_this_month: "—",
            total_restored: "—"
        });

        byId("archiveCount").textContent =
            "Unable to retrieve archived tickets";

        showTableMessage(
            "Unable to load archived tickets."
        );

        showToast(error.message, "error");
    }
}

function createDetail(label, value, wide = false) {
    const detail = document.createElement("div");
    const heading = document.createElement("label");
    const text = document.createElement("p");

    detail.className = wide
        ? "archive-detail wide"
        : "archive-detail";

    heading.textContent = label;

    text.textContent =
        value ?? "Not available";

    detail.append(heading, text);

    return detail;
}

function renderDetails(ticket) {
    const grid = document.createElement("div");

    grid.className = "archive-detail-grid";

    const record = archivedTickets.find(
        item => item.ticket_id === ticket.ticket_id
    );

    grid.append(
        createDetail("Subject", ticket.title, true),

        createDetail(
            "Category",
            ticket.category_name
        ),

        createDetail(
            "Priority",
            formatLabel(ticket.priority)
        ),

        createDetail(
            "Requester",
            ticket.requester_name
        ),

        createDetail(
            "Assigned technician",
            ticket.assigned_name || "Unassigned"
        ),

        createDetail(
            "Status",
            formatLabel(ticket.status)
        ),

        createDetail(
            "Created at",
            formatDate(ticket.created_at)
        ),

        createDetail(
            "Archived by",
            record?.archived_by_name || "Unknown user"
        ),

        createDetail(
            "Archived at",
            formatDate(ticket.archived_at)
        ),

        createDetail(
            "Description",
            ticket.description,
            true
        ),

        createDetail(
            "Resolution",
            ticket.resolution || "No resolution recorded.",
            true
        )
    );

    byId("archiveDetails").replaceChildren(grid);
}

function renderComments(comments) {
    const list = byId("archiveComments");

    list.replaceChildren();

    if (!comments.length) {
        const empty = document.createElement("div");

        empty.className = "comments-empty";

        empty.textContent =
            "No conversation history is available.";

        list.appendChild(empty);

        return;
    }

    comments.forEach(comment => {
        const item = document.createElement("div");
        const avatar = document.createElement("div");
        const content = document.createElement("div");
        const meta = document.createElement("div");
        const author = document.createElement("span");
        const date = document.createElement("span");
        const bubble = document.createElement("div");
        const text = document.createElement("p");

        item.className = "comment-item";
        avatar.className = "comment-avatar";
        content.className = "comment-content";
        meta.className = "comment-meta";
        author.className = "comment-author";
        date.className = "comment-date";

        const name =
            comment.full_name || "Unknown user";

        avatar.textContent = name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map(word => word.charAt(0))
            .join("")
            .toUpperCase();

        author.textContent = name;

        date.textContent =
            formatDate(comment.created_at);

        bubble.className = comment.is_internal
            ? "comment-bubble internal"
            : "comment-bubble";

        if (comment.is_internal) {
            const label = document.createElement("div");

            label.className = "internal-label";
            label.textContent = "Internal IT note";

            bubble.appendChild(label);
        }

        text.className = "comment-text";

        text.textContent = comment.comment;

        bubble.appendChild(text);
        meta.append(author, date);
        content.append(meta, bubble);
        item.append(avatar, content);

        list.appendChild(item);
    });
}

async function openDetails(id) {
    if (isOpening || isRestoring) return;

    isOpening = true;

    try {
        const [
            details,
            conversation,
            activities
        ] = await Promise.all([
            apiRequest(`/api/tickets/${id}`),

            apiRequest(
                `/api/tickets/${id}/comments`
            ),

            window.HelpdeskActivity.fetch(id)
        ]);

        if (!details.ticket.is_archived) {
            await loadArchivedTickets();

            throw new Error(
                "This ticket is no longer archived."
            );
        }

        activeTicket = details.ticket;

        byId("modalTitle").textContent =
            `Archived ${
                formatTicketId(activeTicket.ticket_id)
            }`;

        renderDetails(activeTicket);

        renderComments(conversation.comments);

        window.HelpdeskActivity.render(
            byId("archiveActivity"),
            activities
        );

        if (!archiveModal.open) {
            archiveModal.showModal();
        }

    } catch (error) {
        showToast(error.message, "error");

    } finally {
        isOpening = false;
    }
}

function closeModal() {
    if (isRestoring) return;

    archiveModal.close();

    activeTicket = null;

    byId("archiveDetails").replaceChildren();
    byId("archiveComments").replaceChildren();
    byId("archiveActivity").replaceChildren();
}

async function restoreTicket(id) {
    if (
        isRestoring ||
        window.currentUser?.role !== "admin"
    ) {
        return;
    }

    const confirmed = window.confirm(
        `Restore ${
            formatTicketId(id)
        } to the normal ticket workspace?`
    );

    if (!confirmed) return;

    isRestoring = true;

    const button = byId("restoreFromModal");

    button.disabled = true;

    try {
        const data = await apiRequest(
            `/api/tickets/${id}/restore`,
            {
                method: "PATCH",
                body: JSON.stringify({})
            }
        );

        isRestoring = false;

        if (archiveModal.open) {
            closeModal();
        }

        showToast(data.message);

        await loadArchivedTickets();

    } catch (error) {
        showToast(error.message, "error");

    } finally {
        isRestoring = false;

        button.disabled = false;
    }
}

searchInput.addEventListener("input", applyFilters);

[
    priorityFilter,
    categoryFilter,
    sortFilter
].forEach(element => {
    element.addEventListener("change", applyFilters);
});

byId("resetFilters").addEventListener("click", () => {
    searchInput.value = "";
    priorityFilter.value = "";
    categoryFilter.value = "";
    sortFilter.value = "newest";

    applyFilters();
});

byId("refreshButton").addEventListener(
    "click",
    loadArchivedTickets
);

byId("closeModal").addEventListener(
    "click",
    closeModal
);

byId("cancelButton").addEventListener(
    "click",
    closeModal
);

byId("restoreFromModal").addEventListener(
    "click",
    () => {
        if (activeTicket) {
            restoreTicket(activeTicket.ticket_id);
        }
    }
);

archiveModal.addEventListener("cancel", event => {
    if (isRestoring) {
        event.preventDefault();
    }
});

archiveModal.addEventListener("close", () => {
    activeTicket = null;

    byId("archiveDetails").replaceChildren();
    byId("archiveComments").replaceChildren();
    byId("archiveActivity").replaceChildren();
});

async function initializePage() {
    const user = await window.helpdeskSession;

    if (!user) return;

    if (user.role !== "admin") {
        window.location.replace("/");
        return;
    }

    await loadArchivedTickets();
}

initializePage();
