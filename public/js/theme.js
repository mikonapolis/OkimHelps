(() => {
    const root = document.documentElement;

    const svgNamespace =
        "http://www.w3.org/2000/svg";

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

        node.setAttribute(
            "aria-hidden",
            "true"
        );

        return node;
    }

    function createLogo() {
        const svg = document.createElementNS(
            svgNamespace,
            "svg"
        );

        svg.setAttribute(
            "viewBox",
            "0 0 40 40"
        );

        svg.setAttribute(
            "class",
            "okim-logo-mark"
        );

        svg.setAttribute(
            "aria-hidden",
            "true"
        );

        const outline = document.createElementNS(
            svgNamespace,
            "path"
        );

        outline.setAttribute(
            "d",
            "M20 4 L34 12 V28 L20 36 L6 28 V12 Z"
        );

        outline.setAttribute(
            "fill",
            "none"
        );

        outline.setAttribute(
            "stroke",
            "#ffffff"
        );

        outline.setAttribute(
            "stroke-width",
            "1.8"
        );

        outline.setAttribute(
            "stroke-linejoin",
            "round"
        );

        const check = document.createElementNS(
            svgNamespace,
            "path"
        );

        check.setAttribute(
            "d",
            "M12 20 L18 26 L29 13"
        );

        check.setAttribute(
            "stroke",
            "#67e8f9"
        );

        check.setAttribute(
            "stroke-width",
            "3.5"
        );

        check.setAttribute(
            "stroke-linecap",
            "round"
        );

        check.setAttribute(
            "stroke-linejoin",
            "round"
        );

        check.setAttribute(
            "fill",
            "none"
        );

        svg.append(
            outline,
            check
        );

        return svg;
    }

    function updateBranding() {
        document.title = document.title
            .replace(/HelpDesk Pro/gi, "OkimHelps")
            .replace(/HelpDesk-Pro/gi, "OkimHelps");

        if (!document.title.includes("OkimHelps")) {
            document.title =
                `OkimHelps | ${document.title}`;
        }

        document.querySelectorAll(
            ".brand h1, .brand h2, .brand h3"
        ).forEach(heading => {
            heading.classList.add(
                "okim-brand-name"
            );

            heading.replaceChildren(
                document.createTextNode("Okim"),

                element(
                    "span",
                    "okim-brand-accent",
                    "Helps"
                )
            );
        });

        document.querySelectorAll(
            ".brand-icon"
        ).forEach(container => {
            container.replaceChildren(
                createLogo()
            );
        });

        document.querySelectorAll(
            ".footer, footer"
        ).forEach(footer => {
            const walker = document.createTreeWalker(
                footer,
                NodeFilter.SHOW_TEXT
            );

            let node;

            while ((node = walker.nextNode())) {
                node.nodeValue = node.nodeValue
                    .replace(
                        /HelpDesk Pro/gi,
                        "OkimHelps"
                    );
            }
        });
    }

    function configureChartDefaults() {
        if (typeof window.Chart !== "function") {
            return;
        }

        const styles = getComputedStyle(root);

        const textColor =
            styles.getPropertyValue("--muted").trim();

        const borderColor =
            styles.getPropertyValue("--border").trim();

        window.Chart.defaults.color =
            textColor;

        window.Chart.defaults.borderColor =
            borderColor;

        window.Chart.defaults.font.family =
            "Inter, Segoe UI, sans-serif";

        window.Chart.defaults.font.size =
            11;
    }

    function updateExistingCharts() {
        if (typeof window.Chart !== "function") {
            return;
        }

        const styles = getComputedStyle(root);

        const textColor =
            styles.getPropertyValue("--muted").trim();

        const gridColor =
            styles.getPropertyValue("--border").trim();

        const surfaceColor =
            styles.getPropertyValue("--surface").trim();

        const replacements = {
            "#7c3aed": "#3b82f6",
            "#8b5cf6": "#3b82f6",
            "#a78bfa": "#60a5fa",
            "#7c3aed12": "#3b82f612",
            "#ede9fe": "#dbeafe",
            "#8b5cf620": "#3b82f620",
            "#7c3aed20": "#3b82f620",
            "rgba(124, 58, 237, 0.1)":
                "rgba(59, 130, 246, 0.1)"
        };

        function replaceColor(value) {
            if (Array.isArray(value)) {
                return value.map(replaceColor);
            }

            if (typeof value !== "string") {
                return value;
            }

            return replacements[
                value.toLowerCase()
            ] || value;
        }

        document.querySelectorAll(
            "canvas"
        ).forEach(canvas => {
            const chart =
                window.Chart.getChart(canvas);

            if (!chart) return;

            chart.options.color =
                textColor;

            if (
                chart.options.plugins?.legend?.labels
            ) {
                chart.options.plugins.legend.labels.color =
                    textColor;
            }

            if (chart.options.scales) {
                Object.values(
                    chart.options.scales
                ).forEach(scale => {
                    if (scale.ticks) {
                        scale.ticks.color =
                            textColor;
                    }

                    if (scale.grid) {
                        scale.grid.color =
                            gridColor;
                    }

                    if (scale.border) {
                        scale.border.color =
                            gridColor;
                    }
                });
            }

            chart.data.datasets.forEach(dataset => {
                dataset.backgroundColor =
                    replaceColor(
                        dataset.backgroundColor
                    );

                dataset.borderColor =
                    replaceColor(
                        dataset.borderColor
                    );

                if (
                    chart.config.type === "doughnut" ||
                    chart.config.type === "pie"
                ) {
                    dataset.borderColor =
                        surfaceColor;
                }
            });

            chart.update("none");
        });
    }

    function applyTheme(theme) {
        const selected =
            theme === "light" ? "light" : "dark";

        root.dataset.theme = selected;

        const button = document.getElementById(
            "okimThemeToggle"
        );

        if (button) {
            button.replaceChildren(
                icon(
                    selected === "dark"
                        ? "fa-solid fa-sun"
                        : "fa-solid fa-moon"
                )
            );

            const label =
                selected === "dark"
                    ? "Switch to light mode"
                    : "Switch to dark mode";

            button.title = label;

            button.setAttribute(
                "aria-label",
                label
            );

            button.setAttribute(
                "aria-pressed",
                String(selected === "light")
            );
        }

        configureChartDefaults();

        updateExistingCharts();
    }

    function createThemeToggle() {
        const container =
            document.querySelector(".topbar-right") ||
            document.querySelector(".topbar");

        if (
            !container ||
            document.getElementById("okimThemeToggle")
        ) {
            return;
        }

        const button = element(
            "button",
            "okim-theme-toggle"
        );

        button.id = "okimThemeToggle";
        button.type = "button";

        button.addEventListener("click", () => {
            applyTheme(
                root.dataset.theme === "light"
                    ? "dark"
                    : "light"
            );
        });

        container.prepend(button);
    }

    function createDashboardBanner(user) {
        const pathname =
            window.location.pathname;

        if (
            pathname !== "/" &&
            pathname !== "/index.html"
        ) {
            return;
        }

        if (
            document.getElementById(
                "okimCommandBanner"
            )
        ) {
            return;
        }

        const dashboard = document.querySelector(
            ".dashboard"
        );

        if (!dashboard) return;

        const banner = element(
            "section",
            "okim-command-banner"
        );

        banner.id = "okimCommandBanner";

        const copy = element(
            "div",
            "okim-banner-copy"
        );

        const eyebrow = element(
            "div",
            "okim-banner-eyebrow"
        );

        eyebrow.append(
            icon("fa-solid fa-microchip"),

            document.createTextNode(
                "SERVICE OPERATIONS CENTER"
            )
        );

        const heading = element(
            "h2",
            "",
            "IT Command Center"
        );

        const descriptions = {
            admin:
                "Monitor, manage and optimize your organization's IT services.",

            technician:
                "Manage your assigned requests and deliver reliable IT support.",

            employee:
                "Track your support requests and access IT assistance."
        };

        copy.append(
            eyebrow,
            heading,

            element(
                "p",
                "",
                descriptions[user?.role] ||
                    "Your centralized IT service workspace."
            )
        );

        const actions = element(
            "div",
            "okim-banner-actions"
        );

        const createTicket = element(
            "a",
            "primary-button"
        );

        createTicket.href =
            user?.role === "employee"
                ? "/tickets.html?scope=mine&action=new"
                : "/tickets.html?action=new";

        createTicket.append(
            icon("fa-solid fa-plus"),
            document.createTextNode("Create Ticket")
        );

        actions.appendChild(createTicket);

        if (user?.role === "admin") {
            const reports = element(
                "a",
                "secondary-button"
            );

            reports.href = "/reports.html";

            reports.append(
                icon("fa-solid fa-chart-line"),
                document.createTextNode("View Reports")
            );

            actions.appendChild(reports);

        } else {
            const knowledge = element(
                "a",
                "secondary-button"
            );

            knowledge.href = "/knowledge.html";

            knowledge.append(
                icon("fa-solid fa-book-open"),
                document.createTextNode("Knowledge Base")
            );

            actions.appendChild(knowledge);
        }

        banner.append(
            copy,
            actions
        );

        const pageHeading = dashboard.querySelector(
            ".page-heading"
        );

        if (pageHeading) {
            pageHeading.after(banner);
        } else {
            dashboard.prepend(banner);
        }
    }

    function observeChartChanges() {
        let scheduled = false;

        const observer = new MutationObserver(() => {
            if (scheduled) return;

            scheduled = true;

            requestAnimationFrame(() => {
                scheduled = false;

                updateExistingCharts();
            });
        });

        document.querySelectorAll(
            "canvas"
        ).forEach(canvas => {
            if (canvas.parentElement) {
                observer.observe(
                    canvas.parentElement,
                    {
                        childList: true
                    }
                );
            }
        });

        window.addEventListener("load", () => {
            updateExistingCharts();

            setTimeout(
                updateExistingCharts,
                1000
            );
        });
    }

    async function initialize() {
        updateBranding();

        createThemeToggle();

        applyTheme("dark");

        if (window.helpdeskSession) {
            try {
                const user =
                    await window.helpdeskSession;

                if (user) {
                    createDashboardBanner(user);
                }

            } catch (error) {
                console.error(error.message);
            }
        }

        observeChartChanges();

        updateExistingCharts();
    }

    window.OkimTheme = {
        applyTheme,
        updateExistingCharts
    };

    initialize().catch(error => {
        console.error(
            "Unable to initialize OkimHelps theme:",
            error.message
        );
    });
})();