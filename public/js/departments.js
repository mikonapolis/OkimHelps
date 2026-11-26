
const departmentTable = document.getElementById("departmentTable");
const departmentModal = document.getElementById("departmentModal");
const departmentForm = document.getElementById("departmentForm");
const departmentName = document.getElementById("departmentName");
const submitButton = document.getElementById("submitButton");
const formError = document.getElementById("formError");
const searchInput = document.getElementById("searchInput");
const sortFilter = document.getElementById("sortFilter");
const menuToggle = document.getElementById("menuToggle");

const mobileView = window.matchMedia("(max-width: 900px)");

let departments = [];
let toastTimer;
let isSaving = false;
let isDeleting = false;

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
    if (mobileView.matches) {
        document.body.classList.toggle("sidebar-open");
    } else {
        document.body.classList.toggle("sidebar-collapsed");
    }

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

document.getElementById("currentDate").textContent =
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
    const toast = document.getElementById("toast");

    clearTimeout(toastTimer);

    toast.textContent = message;
    toast.className = `toast ${type}`;
    toast.hidden = false;

    toastTimer = setTimeout(() => {
        toast.hidden = true;
    }, 3500);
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

function updateStats(stats) {
    document.getElementById("totalDepartments").textContent =
        stats.total_departments;

    document.getElementById("assignedUsers").textContent =
        stats.assigned_users;

    document.getElementById("unassignedUsers").textContent =
        stats.unassigned_users;
}

function showTableMessage(message) {
    departmentTable.replaceChildren();

    const row = departmentTable.insertRow();
    const cell = row.insertCell();

    cell.colSpan = 7;
    cell.className = "empty-state";
    cell.textContent = message;
}

function createDepartmentProfile(department) {
    const profile = document.createElement("div");
    const iconBox = document.createElement("div");
    const icon = document.createElement("i");
    const information = document.createElement("div");
    const name = document.createElement("strong");
    const id = document.createElement("small");

    profile.className = "department-profile";
    iconBox.className = "department-icon";
    icon.className = "fa-solid fa-building";
    information.className = "department-information";

    name.textContent = department.department_name;

    id.textContent = `DEP-${
        String(department.department_id).padStart(3, "0")
    }`;

    iconBox.appendChild(icon);
    information.append(name, id);
    profile.append(iconBox, information);

    return profile;
}

function createNumber(value) {
    const element = document.createElement("span");

    element.className = "department-number";
    element.textContent = value;

    return element;
}

function createUnresolvedCount(value) {
    const element = document.createElement("span");

    element.className = Number(value) === 0
        ? "unresolved-count zero"
        : "unresolved-count";

    element.textContent = value;

    return element;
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

    button.setAttribute("aria-label", label);

    icon.className = iconClass;

    button.appendChild(icon);
    button.addEventListener("click", callback);

    return button;
}

function renderDepartments(records) {
    departmentTable.replaceChildren();

    document.getElementById("departmentCount").textContent =
        `${records.length} of ${departments.length} departments`;

    if (!records.length) {
        showTableMessage(
            "No departments match your search."
        );

        return;
    }

    records.forEach(department => {
        const row = departmentTable.insertRow();

        row.insertCell().appendChild(
            createDepartmentProfile(department)
        );

        row.insertCell().appendChild(
            createNumber(department.total_users)
        );

        row.insertCell().appendChild(
            createNumber(department.active_users)
        );

        row.insertCell().appendChild(
            createNumber(department.total_tickets)
        );

        row.insertCell().appendChild(
            createUnresolvedCount(
                department.unresolved_tickets
            )
        );

        row.insertCell().textContent =
            formatDate(department.created_at);

        const actionGroup = document.createElement("div");

        actionGroup.className = "action-group";

        const editButton = createActionButton(
            "fa-solid fa-pen-to-square",
            "edit",
            "Edit department",
            () => openEditModal(
                department.department_id
            )
        );

        const deleteButton = createActionButton(
            "fa-solid fa-trash",
            "delete",
            "Delete department",
            () => deleteDepartment(
                department.department_id
            )
        );

        if (Number(department.total_users) > 0) {
            deleteButton.disabled = true;

            deleteButton.title =
                "Reassign all users before deleting";
        }

        actionGroup.append(
            editButton,
            deleteButton
        );

        row.insertCell().appendChild(actionGroup);
    });
}

function applyFilters() {
    const search = searchInput.value
        .trim()
        .toLowerCase();

    const records = departments.filter(
        department =>
            department.department_name
                .toLowerCase()
                .includes(search)
    );

    const compareNames = (a, b) =>
        a.department_name.localeCompare(
            b.department_name
        );

    switch (sortFilter.value) {
        case "name_desc":
            records.sort(
                (a, b) => compareNames(b, a)
            );
            break;

        case "users":
            records.sort(
                (a, b) =>
                    b.total_users - a.total_users ||
                    compareNames(a, b)
            );
            break;

        case "tickets":
            records.sort(
                (a, b) =>
                    b.total_tickets - a.total_tickets ||
                    compareNames(a, b)
            );
            break;

        case "unresolved":
            records.sort(
                (a, b) =>
                    b.unresolved_tickets -
                    a.unresolved_tickets ||
                    compareNames(a, b)
            );
            break;

        case "newest":
            records.sort(
                (a, b) =>
                    new Date(b.created_at) -
                    new Date(a.created_at) ||
                    b.department_id - a.department_id
            );
            break;

        default:
            records.sort(compareNames);
    }

    renderDepartments(records);
}

async function loadDepartments() {
    try {
        const data = await apiRequest(
            "/api/departments"
        );

        departments = data.departments;

        updateStats(data.stats);
        applyFilters();

    } catch (error) {
        console.error(error);

        departments = [];

        updateStats({
            total_departments: "—",
            assigned_users: "—",
            unassigned_users: "—"
        });

        document.getElementById("departmentCount").textContent =
            "Unable to retrieve departments";

        showTableMessage("Unable to load departments.");

        showToast(error.message, "error");
    }
}

function openCreateModal() {
    if (
        isSaving ||
        window.currentUser?.role !== "admin"
    ) {
        return;
    }

    departmentForm.reset();

    document.getElementById("departmentId").value = "";

    document.getElementById("modalTitle").textContent =
        "Create department";

    document.getElementById("modalSubtitle").textContent =
        "Add a new organizational department.";

    submitButton.textContent = "Create Department";

    formError.textContent = "";

    if (!departmentModal.open) {
        departmentModal.showModal();
    }
}

function openEditModal(id) {
    if (isSaving) return;

    const department = departments.find(
        item => item.department_id === id
    );

    if (!department) return;

    departmentForm.reset();

    document.getElementById("departmentId").value =
        department.department_id;

    departmentName.value =
        department.department_name;

    document.getElementById("modalTitle").textContent =
        "Edit department";

    document.getElementById("modalSubtitle").textContent =
        "Update the organizational department name.";

    submitButton.textContent = "Save Changes";

    formError.textContent = "";

    if (!departmentModal.open) {
        departmentModal.showModal();
    }
}

function closeModal() {
    if (isSaving) return;

    departmentModal.close();
    departmentForm.reset();

    formError.textContent = "";
}

departmentForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (
        isSaving ||
        window.currentUser?.role !== "admin"
    ) {
        return;
    }

    const id = document.getElementById(
        "departmentId"
    ).value;

    const name = departmentName.value.trim();

    if (!name) {
        formError.textContent =
            "Enter a department name.";

        return;
    }

    const payload = {
        department_name: name
    };

    const endpoint = id
        ? `/api/departments/${id}`
        : "/api/departments";

    const method = id ? "PUT" : "POST";

    const originalText = submitButton.textContent;

    isSaving = true;
    submitButton.disabled = true;
    submitButton.textContent = "Saving...";

    formError.textContent = "";

    try {
        const data = await apiRequest(
            endpoint,
            {
                method,
                body: JSON.stringify(payload)
            }
        );

        isSaving = false;

        closeModal();

        showToast(data.message);

        if (!id) {
            searchInput.value = "";
        }

        await loadDepartments();

    } catch (error) {
        formError.textContent = error.message;

    } finally {
        isSaving = false;
        submitButton.disabled = false;
        submitButton.textContent = originalText;
    }
});

async function deleteDepartment(id) {
    if (
        isDeleting ||
        window.currentUser?.role !== "admin"
    ) {
        return;
    }

    const department = departments.find(
        item => item.department_id === id
    );

    if (!department) return;

    if (Number(department.total_users) > 0) {
        showToast(
            "Reassign all users before deleting this department.",
            "error"
        );

        return;
    }

    const confirmed = window.confirm(
        `Delete "${department.department_name}"? This action cannot be undone.`
    );

    if (!confirmed) return;

    isDeleting = true;

    try {
        const data = await apiRequest(
            `/api/departments/${id}`,
            {
                method: "DELETE"
            }
        );

        showToast(data.message);

        await loadDepartments();

    } catch (error) {
        showToast(error.message, "error");

    } finally {
        isDeleting = false;
    }
}

searchInput.addEventListener(
    "input",
    applyFilters
);

sortFilter.addEventListener(
    "change",
    applyFilters
);

document.getElementById("resetFilters")
    .addEventListener("click", () => {
        searchInput.value = "";
        sortFilter.value = "name_asc";

        applyFilters();
    });

document.getElementById("newDepartmentButton")
    .addEventListener("click", openCreateModal);

document.getElementById("refreshButton")
    .addEventListener("click", loadDepartments);

document.getElementById("closeModal")
    .addEventListener("click", closeModal);

document.getElementById("cancelButton")
    .addEventListener("click", closeModal);

departmentModal.addEventListener("cancel", event => {
    if (isSaving) {
        event.preventDefault();
    }
});

async function initializePage() {
    const user = await window.helpdeskSession;

    if (!user) return;

    if (user.role !== "admin") {
        window.location.replace("/");
        return;
    }

    await loadDepartments();
}

initializePage();
