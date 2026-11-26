
(() => {
    const events = {
        TICKET_CREATED: {
            title: "Ticket created",
            icon: "fa-circle-plus",
            color: "purple",
            text: "Support request submitted."
        },

        TICKET_UPDATED: {
            title: "Ticket updated",
            icon: "fa-pen-to-square",
            color: "blue",
            text: "Ticket information was updated."
        },

        STATUS_CHANGED: {
            title: "Status changed",
            icon: "fa-arrows-rotate",
            color: "orange"
        },

        PRIORITY_CHANGED: {
            title: "Priority changed",
            icon: "fa-flag",
            color: "orange"
        },

        TICKET_ASSIGNED: {
            title: "Technician assigned",
            icon: "fa-user-check",
            color: "blue"
        },

        TICKET_REASSIGNED: {
            title: "Technician reassigned",
            icon: "fa-user-group",
            color: "blue"
        },

        TICKET_UNASSIGNED: {
            title: "Technician unassigned",
            icon: "fa-user-minus",
            color: "orange"
        },

        COMMENT_ADDED: {
            title: "Public comment added",
            icon: "fa-comment",
            color: "purple",
            text: "Added a public comment to the conversation."
        },

        INTERNAL_NOTE_ADDED: {
            title: "Internal note added",
            icon: "fa-lock",
            color: "orange",
            text: "Added a private IT support note."
        },

        TICKET_ARCHIVED: {
            title: "Ticket archived",
            icon: "fa-box-archive",
            color: "gray",
            text: "Ticket moved to the archived workspace."
        },

        TICKET_RESTORED: {
            title: "Ticket restored",
            icon: "fa-box-open",
            color: "green",
            text: "Ticket returned to the normal workspace."
        }
    };

    function formatLabel(value) {
        return String(value || "Unknown")
            .replaceAll("_", " ")
            .replace(/\b\w/g, letter =>
                letter.toUpperCase()
            );
    }

    function formatDate(value) {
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

    function describe(activity) {
        const details = activity.details || {};

        switch (activity.action) {
            case "STATUS_CHANGED":
                return `${
                    formatLabel(details.previous_status)
                } → ${
                    formatLabel(details.new_status)
                }`;

            case "PRIORITY_CHANGED":
                return `${
                    formatLabel(details.previous_priority)
                } → ${
                    formatLabel(details.new_priority)
                }`;

            case "TICKET_ASSIGNED":
                return `Assigned to ${
                    details.new_name || "Unknown user"
                }.`;

            case "TICKET_REASSIGNED":
                return `${
                    details.previous_name || "Unknown user"
                } → ${
                    details.new_name || "Unknown user"
                }`;

            case "TICKET_UNASSIGNED":
                return `Removed assignment from ${
                    details.previous_name || "Unknown user"
                }.`;

            default:
                return events[activity.action]?.text ||
                    "Ticket activity recorded.";
        }
    }

    function createActivity(activity) {
        const configuration = events[activity.action] || {
            title: "Ticket activity",
            icon: "fa-clock",
            color: "gray"
        };

        const item = document.createElement("div");
        const iconBox = document.createElement("div");
        const icon = document.createElement("i");
        const content = document.createElement("div");
        const meta = document.createElement("div");
        const title = document.createElement("strong");
        const date = document.createElement("time");
        const author = document.createElement("p");
        const description = document.createElement("p");

        item.className = "activity-item";

        iconBox.className =
            `activity-icon ${configuration.color}`;

        icon.className =
            `fa-solid ${configuration.icon}`;

        iconBox.appendChild(icon);

        content.className = "activity-content";
        meta.className = "activity-meta";

        title.textContent = configuration.title;

        if (activity.action === "STATUS_CHANGED") {
            const status = activity.details?.new_status;

            if (status === "resolved") {
                title.textContent = "Ticket resolved";
                iconBox.className = "activity-icon green";
                icon.className = "fa-solid fa-circle-check";
            }

            if (status === "closed") {
                title.textContent = "Ticket closed";
                iconBox.className = "activity-icon gray";
                icon.className = "fa-solid fa-lock";
            }
        }

        date.textContent =
            formatDate(activity.created_at);

        author.className = "activity-author";

        author.textContent =
            activity.performed_by || "System";

        description.className =
            "activity-description";

        description.textContent =
            describe(activity);

        meta.append(title, date);

        content.append(
            meta,
            author,
            description
        );

        item.append(iconBox, content);

        return item;
    }

    function showEmpty(container, message) {
        const element = document.createElement("div");

        element.className = "activity-empty";
        element.textContent = message;

        container.replaceChildren(element);
    }

    function render(container, activities) {
        container.replaceChildren();

        const header = document.createElement("div");
        const heading = document.createElement("div");
        const title = document.createElement("h3");
        const icon = document.createElement("i");
        const count = document.createElement("p");
        const list = document.createElement("div");

        header.className = "activity-header";

        icon.className = "fa-solid fa-clock-rotate-left";

        title.append(
            icon,
            document.createTextNode("Ticket activity")
        );

        count.textContent =
            `${activities.length} recorded event${
                activities.length === 1 ? "" : "s"
            }`;

        heading.append(title, count);
        header.appendChild(heading);

        list.className = "activity-list";

        if (!activities.length) {
            showEmpty(
                list,
                "No activity has been recorded."
            );
        } else {
            activities.forEach(activity => {
                list.appendChild(
                    createActivity(activity)
                );
            });
        }

        container.append(header, list);
    }

    async function fetchActivity(id) {
        const response = await fetch(
            `/api/tickets/${id}/activity`,
            {
                cache: "no-store"
            }
        );

        if (response.status === 401) {
            window.location.replace("/login.html");

            throw new Error("Your session has expired.");
        }

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(
                data.message || "Unable to load activity."
            );
        }

        return data.activities;
    }

    window.HelpdeskActivity = {
        render,
        fetch: fetchActivity
    };

    const modal = document.getElementById(
        "ticketModal"
    );

    if (!modal) return;

    const ticketId = document.getElementById(
        "ticketId"
    );

    const formError = document.getElementById(
        "formError"
    );

    const section = document.createElement("section");

    section.className = "activity-section";
    section.id = "ticketActivitySection";
    section.hidden = true;

    formError.before(section);

    let generation = 0;
    let activeId = "";

    async function refreshActivity() {
        if (!modal.open || !ticketId.value) return;

        const id = ticketId.value;
        const token = ++generation;

        activeId = id;
        section.hidden = false;

        showEmpty(section, "Loading ticket activity...");

        try {
            const activities = await fetchActivity(id);

            if (
                token !== generation ||
                !modal.open ||
                ticketId.value !== id
            ) {
                return;
            }

            render(section, activities);

        } catch (error) {
            if (
                token !== generation ||
                !modal.open ||
                ticketId.value !== id
            ) {
                return;
            }

            showEmpty(section, error.message);

        } finally {
            if (
                token === generation &&
                modal.open &&
                ticketId.value === id
            ) {
                const button = document.createElement(
                    "button"
                );

                const icon = document.createElement("i");

                button.type = "button";
                button.className = "icon-button";

                button.title = "Refresh activity";

                button.setAttribute(
                    "aria-label",
                    "Refresh activity"
                );

                icon.className =
                    "fa-solid fa-rotate-right";

                button.appendChild(icon);

                button.addEventListener(
                    "click",
                    refreshActivity
                );

                const header = section.querySelector(
                    ".activity-header"
                );

                if (header) {
                    header.appendChild(button);
                } else {
                    section.appendChild(button);
                }
            }
        }
    }

    function synchronize() {
        if (!modal.open || !ticketId.value) {
            generation++;
            activeId = "";
            section.hidden = true;
            section.replaceChildren();
            return;
        }

        if (ticketId.value !== activeId) {
            refreshActivity();
        }
    }

    const observer = new MutationObserver(
        synchronize
    );

    observer.observe(modal, {
        attributes: true,
        attributeFilter: ["open"]
    });

    [
        "assignmentMessage",
        "commentMessage"
    ].forEach(id => {
        const element = document.getElementById(id);

        if (!element) return;

        const watcher = new MutationObserver(() => {
            if (
                modal.open &&
                element.textContent.trim() &&
                !element.classList.contains("error")
            ) {
                refreshActivity();
            }
        });

        watcher.observe(element, {
            childList: true,
            characterData: true,
            subtree: true
        });
    });

    synchronize();
})();
