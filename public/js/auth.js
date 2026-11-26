
const authForm = document.getElementById("authForm");

const fullName = document.getElementById("fullName");
const email = document.getElementById("email");
const password = document.getElementById("password");

const confirmPassword = document.getElementById(
    "confirmPassword"
);

const submitButton = document.getElementById(
    "submitButton"
);

const authMessage = document.getElementById(
    "authMessage"
);

const passwordToggle = document.getElementById(
    "passwordToggle"
);

const isRegister =
    window.location.pathname === "/register.html";

function configurePage() {
    if (!isRegister) {
        return;
    }

    document.title = "HelpDesk Pro | Register";

    document.getElementById("authTitle").textContent =
        "Create your account";

    document.getElementById("authSubtitle").textContent =
        "Get started with HelpDesk Pro.";

    document.getElementById("nameGroup").hidden = false;

    document.getElementById("confirmGroup").hidden = false;

    document.getElementById("passwordHint").hidden = false;

    fullName.required = true;
    confirmPassword.required = true;
    password.minLength = 12;

    password.autocomplete = "new-password";

    submitButton.textContent = "Create account";

    document.getElementById("switchText").textContent =
        "Already have an account?";

    const switchLink = document.getElementById(
        "switchLink"
    );

    switchLink.textContent = "Sign in";
    switchLink.href = "/login.html";
}

function showMessage(message, type = "error") {
    authMessage.textContent = message;
    authMessage.className = `auth-message ${type}`;
    authMessage.hidden = false;
}

passwordToggle.addEventListener("click", () => {
    const isHidden = password.type === "password";

    password.type = isHidden
        ? "text"
        : "password";

    const icon = passwordToggle.querySelector("i");

    icon.className = isHidden
        ? "fa-solid fa-eye-slash"
        : "fa-solid fa-eye";

    passwordToggle.setAttribute(
        "aria-label",
        isHidden
            ? "Hide password"
            : "Show password"
    );
});

authForm.addEventListener("submit", async event => {
    event.preventDefault();

    authMessage.hidden = true;

    if (
        isRegister &&
        password.value !== confirmPassword.value
    ) {
        showMessage("Passwords do not match.");
        return;
    }

    if (
        new TextEncoder().encode(password.value).length > 72
    ) {
        showMessage("Password exceeds the supported length.");
        return;
    }

    const payload = {
        email: email.value.trim().toLowerCase(),
        password: password.value
    };

    if (isRegister) {
        payload.full_name = fullName.value.trim();
    }

    const originalText = submitButton.textContent;

    submitButton.disabled = true;
    submitButton.textContent = "Please wait...";

    try {
        const endpoint = isRegister
            ? "/api/auth/register"
            : "/api/auth/login";

        const response = await fetch(endpoint, {
            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify(payload)
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(
                data.message || "Authentication failed."
            );
        }

        if (isRegister) {
            authForm.reset();

            window.location.replace(
                "/login.html?registered=true"
            );
        } else {
            window.location.replace("/");
        }

    } catch (error) {
        showMessage(error.message);
    } finally {
        submitButton.disabled = false;
        submitButton.textContent = originalText;
    }
});

async function checkSession() {
    try {
        const response = await fetch(
            "/api/auth/me",
            {
                cache: "no-store"
            }
        );

        if (response.ok) {
            window.location.replace("/");
        }
    } catch (error) {
        console.error(error);
    }
}

configurePage();

const params = new URLSearchParams(
    window.location.search
);

if (
    !isRegister &&
    params.get("registered") === "true"
) {
    showMessage(
        "Account created successfully. You can now sign in.",
        "success"
    );

    window.history.replaceState(
        {},
        "",
        "/login.html"
    );
}

checkSession();
