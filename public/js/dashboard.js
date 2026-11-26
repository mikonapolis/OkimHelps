
const menuToggle = document.getElementById("menuToggle");
const connectionStatus = document.getElementById("connectionStatus");

let activityChart;
let priorityChart;

if (typeof Chart !== "undefined") {
    Chart.defaults.font.family = "Inter, sans-serif";
    Chart.defaults.color = "#71717a";
    Chart.defaults.font.size = 11;
}

const mobileView = window.matchMedia("(max-width: 900px)");

function updateMenuState() {
    const expanded = mobileView.matches
        ? document.body.classList.contains("sidebar-open")
        : !document.body.classList.contains("sidebar-collapsed");

    menuToggle.setAttribute("aria-expanded", String(expanded));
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

function formatLabel(value) {
    return String(value).replaceAll("_", " ");
}

function updateStats(stats) {
    document.getElementById("totalTickets").textContent =
        stats.total;

    document.getElementById("openTickets").textContent =
        stats.open;

    document.getElementById("progressTickets").textContent =
        stats.in_progress;

    document.getElementById("resolvedTickets").textContent =
        stats.resolved;
}

function renderActivityChart(activity) {
    if (typeof Chart === "undefined") return;

    const labels = activity.map(item =>
        new Date(item.date + "T00:00:00").toLocaleDateString(
            "en-US",
            {
                month: "short",
                day: "numeric"
            }
        )
    );

    const values = activity.map(item => item.count);

    if (activityChart) {
        activityChart.destroy();
    }

    const canvas = document.getElementById("activityChart");
    const context = canvas.getContext("2d");

    const gradient = context.createLinearGradient(
        0,
        0,
        0,
        270
    );

    gradient.addColorStop(0, "rgba(124, 58, 237, 0.20)");
    gradient.addColorStop(1, "rgba(124, 58, 237, 0.01)");

    activityChart = new Chart(canvas, {
        type: "line",

        data: {
            labels: labels,

            datasets: [{
                label: "Tickets Created",
                data: values,
                borderColor: "#7c3aed",
                backgroundColor: gradient,
                borderWidth: 2.5,
                pointRadius: 4,
                pointHoverRadius: 6,
                pointBackgroundColor: "#7c3aed",
                pointBorderColor: "#ffffff",
                pointBorderWidth: 2,
                tension: 0.4,
                fill: true
            }]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,

            interaction: {
                intersect: false,
                mode: "index"
            },

            plugins: {
                legend: {
                    display: false
                },

                tooltip: {
                    backgroundColor: "#19181f",
                    titleColor: "#ffffff",
                    bodyColor: "#e4e4e7",
                    padding: 12,
                    cornerRadius: 8,
                    displayColors: false
                }
            },

            scales: {
                y: {
                    beginAtZero: true,
                    suggestedMax: 5,

                    ticks: {
                        precision: 0,
                        padding: 10
                    },

                    grid: {
                        color: "#f0eef5"
                    },

                    border: {
                        display: false
                    }
                },

                x: {
                    grid: {
                        display: false
                    },

                    border: {
                        display: false
                    },

                    ticks: {
                        padding: 10
                    }
                }
            }
        }
    });
}

function renderPriorityChart(priorities) {
    if (typeof Chart === "undefined") return;

    const order = [
        "critical",
        "high",
        "medium",
        "low"
    ];

    const values = order.map(priority => {
        const item = priorities.find(
            row => row.priority === priority
        );

        return item ? item.count : 0;
    });

    const total = values.reduce(
        (sum, value) => sum + value,
        0
    );

    const hasData = total > 0;

    if (priorityChart) {
        priorityChart.destroy();
    }

    const centerText = {
        id: "centerText",

        afterDraw(chart) {
            const { ctx, chartArea } = chart;

            if (!chartArea) return;

            const x = (
                chartArea.left + chartArea.right
            ) / 2;

            const y = (
                chartArea.top + chartArea.bottom
            ) / 2;

            ctx.save();

            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            ctx.font = "800 30px Inter, sans-serif";
            ctx.fillStyle = "#24212c";

            ctx.fillText(total, x, y - 8);

            ctx.font = "500 11px Inter, sans-serif";
            ctx.fillStyle = "#71717a";

            ctx.fillText("Total tickets", x, y + 16);

            ctx.restore();
        }
    };

    priorityChart = new Chart(
        document.getElementById("priorityChart"),
        {
            type: "doughnut",

            data: {
                labels: hasData
                    ? [
                        "Critical",
                        "High",
                        "Medium",
                        "Low"
                    ]
                    : ["No tickets yet"],

                datasets: [{
                    data: hasData ? values : [1],

                    backgroundColor: hasData
                        ? [
                            "#ef4444",
                            "#f59e0b",
                            "#8b5cf6",
                            "#10b981"
                        ]
                        : ["#ede9fe"],

                    borderWidth: 0,
                    hoverOffset: hasData ? 6 : 0,
                    spacing: hasData ? 3 : 0,
                    borderRadius: hasData ? 5 : 0
                }]
            },

            plugins: [centerText],

            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: "76%",

                layout: {
                    padding: 10
                },

                plugins: {
                    legend: {
                        position: "bottom",

                        labels: {
                            usePointStyle: true,
                            pointStyle: "circle",
                            padding: 18,
                            boxWidth: 8,
                            boxHeight: 8
                        }
                    },

                    tooltip: {
                        enabled: hasData,
                        backgroundColor: "#19181f",
                        padding: 12,
                        cornerRadius: 8
                    }
                }
            }
        }
    );
}

function showTableMessage(message) {
    const tbody = document.getElementById("recentTickets");

    tbody.replaceChildren();

    const row = tbody.insertRow();
    const cell = row.insertCell();

    cell.colSpan = 6;
    cell.className = "empty-state";
    cell.textContent = message;
}

function createTag(value) {
    const tag = document.createElement("span");

    tag.className = `tag ${value}`;
    tag.textContent = formatLabel(value);

    return tag;
}

function renderRecentTickets(tickets) {
    const tbody = document.getElementById("recentTickets");

    tbody.replaceChildren();

    if (tickets.length === 0) {
        showTableMessage("No tickets found.");
        return;
    }

    tickets.forEach(ticket => {
        const row = tbody.insertRow();

        const ticketId = `HD-${String(
            ticket.ticket_id
        ).padStart(4, "0")}`;

        row.insertCell().textContent = ticketId;

        row.insertCell().textContent = ticket.title;

        row.insertCell().textContent =
            ticket.category_name;

        const priorityCell = row.insertCell();

        priorityCell.appendChild(
            createTag(ticket.priority)
        );

        const statusCell = row.insertCell();

        statusCell.appendChild(
            createTag(ticket.status)
        );

        row.insertCell().textContent =
            new Date(ticket.created_at).toLocaleDateString(
                "en-US",
                {
                    month: "short",
                    day: "numeric",
                    year: "numeric"
                }
            );
    });
}

async function loadDashboard() {
    try {
        const response = await fetch("/api/dashboard", {
            cache: "no-store"
        });

       if (response.status === 401) {
    window.location.replace("/login.html");
    return;
}

if (!response.ok) {
    throw new Error("Dashboard request failed.");
}

        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message);
        }

        updateStats(data.stats);

        renderRecentTickets(data.recentTickets);

        connectionStatus.textContent = "Database Connected";

        connectionStatus.className =
            "connection-status online";

        try {
            renderActivityChart(data.activity);
            renderPriorityChart(data.priorities);
        } catch (chartError) {
            console.error("Chart error:", chartError);
        }

    } catch (error) {
        console.error(error);

        connectionStatus.textContent =
            "Unable to Load Dashboard";

        connectionStatus.className =
            "connection-status offline";

        showTableMessage("Unable to load ticket data.");
    }
}

window.helpdeskSession.then(user => {
    if (user) {
        loadDashboard();
    }
});