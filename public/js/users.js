
const userTable = document.getElementById("userTable");
const userModal = document.getElementById("userModal");
const userForm = document.getElementById("userForm");
const submitButton = document.getElementById("submitButton");
const formError = document.getElementById("formError");

const searchInput = document.getElementById("searchInput");
const roleFilter = document.getElementById("roleFilter");
const statusFilter = document.getElementById("statusFilter");
const departmentFilter = document.getElementById("departmentFilter");

const userDepartment = document.getElementById("userDepartment");
const menuToggle = document.getElementById("menuToggle");

const mobileView = window.matchMedia("(max-width: 900px)");

let users = [];
let departments = [];
let toastTimer;
let isSaving = false;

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

function getInitials(name) {
    return name.trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(word => word.charAt(0))
        .join("")
        .toUpperCase();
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

function updateStats() {
    const activeUsers = users.filter(
        user => user.is_active
    );

    document.getElementById("totalUsers").textContent =
        users.length;

    document.getElementById("totalAdmins").textContent =
        activeUsers.filter(
            user => user.role === "admin"
        ).length;

    document.getElementById("totalTechnicians").textContent =
        activeUsers.filter(
            user => user.role === "technician"
        ).length;

    document.getElementById("totalEmployees").textContent =
        activeUsers.filter(
            user => user.role === "employee"
        ).length;
}

function populateDepartments(select, placeholder) {
    const previousValue = select.value;

    select.replaceChildren();

    select.appendChild(
        new Option(placeholder, "")
    );

    departments.forEach(department => {
        select.appendChild(
            new Option(
                department.department_name,
                department.department_id
            )
        );
    });

    if (
        Array.from(select.options).some(
            option => option.value === previousValue
        )
    ) {
        select.value = previousValue;
    }
}

async function loadDepartments() {
    const data = await apiRequest(
        "/api/users/departments"
    );

    departments = data.departments;

    populateDepartments(
        departmentFilter,
        "All departments"
    );

    populateDepartments(
        userDepartment,
        "Unassigned"
    );
}

function createUserProfile(user) {
    const profile = document.createElement("div");
    const avatar = document.createElement("div");
    const information = document.createElement("div");
    const name = document.createElement("strong");
    const email = document.createElement("small");

    profile.className = "user-profile";
    avatar.className = "user-avatar";
    information.className = "user-information";

    avatar.textContent = getInitials(user.full_name);
    name.textContent = user.full_name;
    email.textContent = user.email;

    information.append(name, email);
    profile.append(avatar, information);

    return profile;
}

function createRoleTag(role) {
    const tag = document.createElement("span");

    tag.className = `role-tag ${role}`;
    tag.textContent = role;

    return tag;
}

function createStatusTag(active) {
    const tag = document.createElement("span");

    tag.className = active
        ? "account-status active"
        : "account-status inactive";

    tag.textContent = active
        ? "Active"
        : "Inactive";

    return tag;
}

function createEditButton(user) {
    const button = document.createElement("button");
    const icon = document.createElement("i");

    button.type = "button";
    button.className = "action-button edit";
    button.title = "Edit user";

    button.setAttribute(
        "aria-label",
        `Edit ${user.full_name}`
    );

    icon.className = "fa-solid fa-pen-to-square";

    button.appendChild(icon);

    if (
        user.email ===
        "developer@helpdesk.example"
    ) {
        button.disabled = true;
        button.title = "Retired development account";
    }

    button.addEventListener("click", () => {
        openEditModal(user.user_id);
    });

    return button;
}

function showTableMessage(message) {
    userTable.replaceChildren();

    const row = userTable.insertRow();
    const cell = row.insertCell();

    cell.colSpan = 6;
    cell.className = "empty-state";
    cell.textContent = message;
}

function renderUsers(records) {
    userTable.replaceChildren();

    document.getElementById("userCount").textContent =
        `${records.length} of ${users.length} accounts`;

    if (!records.length) {
        showTableMessage(
            "No users match your search or filters."
        );

        return;
    }

    records.forEach(user => {
        const row = userTable.insertRow();

        row.insertCell().appendChild(
            createUserProfile(user)
        );

        row.insertCell().appendChild(
            createRoleTag(user.role)
        );

        row.insertCell().textContent =
            user.department_name || "Unassigned";

        row.insertCell().appendChild(
            createStatusTag(user.is_active)
        );

        row.insertCell().textContent =
            formatDate(user.created_at);

        row.insertCell().appendChild(
            createEditButton(user)
        );
    });
}

function applyFilters() {
    const search = searchInput.value
        .trim()
        .toLowerCase();

    const role = roleFilter.value;
    const status = statusFilter.value;
    const department = departmentFilter.value;

    const filteredUsers = users.filter(user => {
        const matchesSearch =
            user.full_name.toLowerCase().includes(search) ||
            user.email.toLowerCase().includes(search);

        const matchesRole =
            !role || user.role === role;

        const matchesStatus =
            !status ||
            (
                status === "active"
                    ? user.is_active
                    : !user.is_active
            );

        const matchesDepartment =
            !department ||
            String(user.department_id) === department;

        return (
            matchesSearch &&
            matchesRole &&
            matchesStatus &&
            matchesDepartment
        );
    });

    renderUsers(filteredUsers);
}

async function loadUsers() {
    try {
        const data = await apiRequest("/api/users");

        users = data.users;

        updateStats();
        applyFilters();

    } catch (error) {
        console.error(error);

        users = [];

        updateStats();

        document.getElementById("userCount").textContent =
            "Unable to retrieve users";

        showTableMessage("Unable to load users.");

        showToast(error.message, "error");
    }
}

function openEditModal(id) {
    if (isSaving) return;

    const user = users.find(
        item => item.user_id === id
    );

    if (!user) return;

    if (
        user.email ===
        "developer@helpdesk.example"
    ) {
        return;
    }

    userForm.reset();

    formError.textContent = "";

    document.getElementById("userId").value =
        user.user_id;

    document.getElementById("userName").value =
        user.full_name;

    document.getElementById("userEmail").value =
        user.email;

    document.getElementById("userRole").value =
        user.role;

    userDepartment.value =
        user.department_id ?? "";

    document.getElementById("userStatus").value =
        user.is_active ? "active" : "inactive";

    const isSelf =
        user.user_id === window.currentUser.user_id;

    document.getElementById("userRole").disabled =
        isSelf;

    document.getElementById("userStatus").disabled =
        isSelf;

    if (!userModal.open) {
        userModal.showModal();
    }
}

function closeModal() {
    if (isSaving) return;

    userModal.close();
    userForm.reset();

    formError.textContent = "";
}

userForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (isSaving) return;

    const id = Number(
        document.getElementById("userId").value
    );

    const existingUser = users.find(
        user => user.user_id === id
    );

    if (!existingUser) return;

    const payload = {
        role: document.getElementById("userRole").value,

        department_id: userDepartment.value
            ? Number(userDepartment.value)
            : null,

        is_active:
            document.getElementById("userStatus").value
                === "active"
    };

    if (
        payload.role !== existingUser.role ||
        payload.is_active !== existingUser.is_active
    ) {
        const confirmed = window.confirm(
            "Save these account permission changes?"
        );

        if (!confirmed) return;
    }

    isSaving = true;
    submitButton.disabled = true;
    submitButton.textContent = "Saving...";

    formError.textContent = "";

    try {
        const data = await apiRequest(
            `/api/users/${id}`,
            {
                method: "PUT",
                body: JSON.stringify(payload)
            }
        );

        isSaving = false;

        closeModal();

        showToast(data.message);

        await loadUsers();

    } catch (error) {
        formError.textContent = error.message;

    } finally {
        isSaving = false;
        submitButton.disabled = false;
        submitButton.textContent = "Save Changes";
    }
});

searchInput.addEventListener("input", applyFilters);

[
    roleFilter,
    statusFilter,
    departmentFilter
].forEach(element => {
    element.addEventListener(
        "change",
        applyFilters
    );
});

document.getElementById("resetFilters")
    .addEventListener("click", () => {
        searchInput.value = "";
        roleFilter.value = "";
        statusFilter.value = "";
        departmentFilter.value = "";

        applyFilters();
    });

document.getElementById("refreshButton")
    .addEventListener("click", async () => {
        try {
            await loadDepartments();
            await loadUsers();
        } catch (error) {
            showToast(error.message, "error");
        }
    });

document.getElementById("closeModal")
    .addEventListener("click", closeModal);

document.getElementById("cancelButton")
    .addEventListener("click", closeModal);

userModal.addEventListener("cancel", event => {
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

    try {
        await loadDepartments();
        await loadUsers();

    } catch (error) {
        showTableMessage("Unable to load user management.");

        showToast(error.message, "error");
    }
}

initializePage();
