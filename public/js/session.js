window.currentUser = null;

function configureNavigation(user) {
    const adminModules = [
        "Users",
        "Departments",
        "Reports",
        "Settings",
        "Archived Tickets"
    ];

    const pages = {
        Users: "/users.html",
        Departments: "/departments.html",
        Reports: "/reports.html",
        "My Tickets": "/tickets.html?scope=mine",
        "Archived Tickets": "/archived.html",
        "Knowledge Base": "/knowledge.html",
        "SLA Management": "/sla.html"
    };

    const workspace = document.querySelector(
        ".navigation"
    );

    const management = Array.from(
        document.querySelectorAll(".navigation")
    )[1];

    function addNavigationLink(
        container,
        name,
        href,
        iconClass,
        beforeName = null
    ) {
        if (!container) return;

        const links = Array.from(
            container.querySelectorAll(".nav-link")
        );

        const existing = links.find(link =>
            link.querySelector("span")
                ?.textContent.trim() === name
        );

        if (existing) return;

        const anchor = document.createElement("a");
        const icon = document.createElement("i");
        const label = document.createElement("span");

        anchor.className = "nav-link";
        anchor.href = href;

        icon.className = iconClass;
        label.textContent = name;

        anchor.append(icon, label);

        const before = links.find(link =>
            link.querySelector("span")
                ?.textContent.trim() === beforeName
        );

        if (before) {
            container.insertBefore(
                anchor,
                before
            );
        } else {
            container.appendChild(anchor);
        }
    }

    if (user.role === "admin") {
        addNavigationLink(
            workspace,
            "Archived Tickets",
            "/archived.html",
            "fa-solid fa-box-archive",
            "Knowledge Base"
        );

        addNavigationLink(
            management,
            "Reports",
            "/reports.html",
            "fa-solid fa-chart-simple",
            "Users"
        );
    }

    addNavigationLink(
        workspace,
        "Knowledge Base",
        "/knowledge.html",
        "fa-solid fa-book"
    );

    addNavigationLink(
        workspace,
        "SLA Management",
        "/sla.html",
        "fa-solid fa-stopwatch"
    );

    document.querySelectorAll(
        ".navigation .nav-link"
    ).forEach(link => {
        const label = link.querySelector("span");

        if (!label) return;

        const name = label.textContent.trim();

        if (
            adminModules.includes(name) &&
            user.role !== "admin"
        ) {
            link.hidden = true;
            link.style.display = "none";
            return;
        }

        if (
            name === "All Tickets" &&
            user.role === "employee"
        ) {
            link.hidden = true;
            link.style.display = "none";
            return;
        }

        if (
            name === "All Tickets" &&
            user.role === "technician"
        ) {
            label.textContent = "Accessible Tickets";
        }

        if (
            Object.hasOwn(pages, name) &&
            link.tagName === "BUTTON"
        ) {
            const anchor = document.createElement("a");

            anchor.className = link.className;
            anchor.href = pages[name];

            Array.from(link.childNodes).forEach(node => {
                anchor.appendChild(
                    node.cloneNode(true)
                );
            });

            link.replaceWith(anchor);
        }
    });

    document.querySelectorAll(
        ".nav-label"
    ).forEach(label => {
        if (
            label.textContent.trim() === "MANAGEMENT" &&
            user.role !== "admin"
        ) {
            label.hidden = true;
            label.style.display = "none";
        }
    });

    if (user.role === "employee") {
        document.querySelectorAll(
            'a[href="/tickets.html"]'
        ).forEach(link => {
            if (!link.classList.contains("nav-link")) {
                link.href = "/tickets.html?scope=mine";
            }
        });

        document.querySelectorAll(
            'a[href="/tickets.html?action=new"]'
        ).forEach(link => {
            link.href =
                "/tickets.html?scope=mine&action=new";
        });
    }

    document.querySelectorAll(
        ".navigation a.nav-link"
    ).forEach(link => {
        const target = new URL(
            link.href,
            window.location.origin
        );

        const current = new URL(
            window.location.href
        );

        let active =
            target.pathname === current.pathname;

        if (target.pathname === "/tickets.html") {
            const currentScope =
                user.role === "employee"
                    ? "mine"
                    : current.searchParams.get("scope") ||
                        "all";

            const targetScope =
                target.searchParams.get("scope") ||
                "all";

            active =
                active &&
                currentScope === targetScope;
        }

        if (
            target.pathname === "/" &&
            current.pathname === "/index.html"
        ) {
            active = true;
        }

        link.classList.toggle(
            "active",
            active
        );
    });
}

function loadStylesheet(pathname) {
    const exists = Array.from(
        document.querySelectorAll('link[rel="stylesheet"]')
    ).some(link =>
        new URL(
            link.href,
            window.location.origin
        ).pathname === pathname
    );

    if (exists) return;

    const stylesheet = document.createElement("link");

    stylesheet.rel = "stylesheet";
    stylesheet.href = pathname;

    document.head.appendChild(stylesheet);
}

function loadScript(pathname) {
    const exists = Array.from(
        document.querySelectorAll("script[src]")
    ).some(script =>
        new URL(
            script.src,
            window.location.origin
        ).pathname === pathname
    );

    if (exists) return;

    const script = document.createElement("script");

    script.src = pathname;

    script.addEventListener("error", () => {
        console.error(
            `Unable to load module: ${pathname}`
        );
    });

    document.head.appendChild(script);
}

function loadActivityModule() {
    if (window.location.pathname !== "/tickets.html") {
        return;
    }

    loadStylesheet("/css/archived.css");

    if (!window.HelpdeskActivity) {
        loadScript("/js/activity.js");
    }
}

function loadSLAModule() {
    const allowedPages = [
        "/",
        "/index.html",
        "/tickets.html"
    ];

    if (
        !allowedPages.includes(
            window.location.pathname
        )
    ) {
        return;
    }

    loadStylesheet("/css/sla.css");

    if (!window.HelpdeskSLA) {
        loadScript("/js/sla-integration.js");
    }
}

async function initializeSession() {
    try {
        const response = await fetch(
            "/api/auth/me",
            {
                cache: "no-store"
            }
        );

        if (response.status === 401) {
            window.location.replace("/login.html");
            return null;
        }

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message);
        }

        window.currentUser = data.user;

        const profileName = document.getElementById(
            "profileName"
        );

        const profileRole = document.getElementById(
            "profileRole"
        );

        const profileAvatar = document.getElementById(
            "profileAvatar"
        );

        if (profileName) {
            profileName.textContent =
                data.user.full_name;
        }

        if (profileRole) {
            profileRole.textContent =
                data.user.role.charAt(0).toUpperCase() +
                data.user.role.slice(1);
        }

        if (profileAvatar) {
            profileAvatar.textContent =
                data.user.full_name
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map(name => name.charAt(0))
                    .join("")
                    .toUpperCase();
        }

        configureNavigation(data.user);

        loadActivityModule();

        loadSLAModule();

        return data.user;

    } catch (error) {
        console.error(error.message);

        alert("Unable to verify your session.");

        return null;
    }
}

async function signOut() {
    try {
        const response = await fetch(
            "/api/auth/logout",
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({})
            }
        );

        if (
            response.ok ||
            response.status === 401
        ) {
            window.location.replace("/login.html");
            return;
        }

        const data = await response.json();

        throw new Error(data.message);

    } catch (error) {
        alert(
            error.message || "Unable to sign out."
        );
    }
}

document.getElementById("logoutButton")
    ?.addEventListener(
        "click",
        signOut
    );

window.addEventListener("pageshow", event => {
    if (event.persisted) {
        window.location.reload();
    }
});

window.helpdeskSession = initializeSession();