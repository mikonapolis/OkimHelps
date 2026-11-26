
(() => {
    const modal = document.getElementById("ticketModal");

    const section = document.getElementById("commentsSection");
    const list = document.getElementById("commentsList");
    const count = document.getElementById("commentCount");

    const composer = document.getElementById("commentComposer");
    const input = document.getElementById("commentInput");

    const visibility = document.getElementById(
        "commentVisibility"
    );

    const sendButton = document.getElementById("sendComment");
    const refreshButton = document.getElementById("refreshComments");

    const internalNotice = document.getElementById("internalNotice");

    const closedNotice = document.getElementById(
        "closedCommentNotice"
    );

    const message = document.getElementById("commentMessage");

    const characterCount = document.getElementById(
        "characterCount"
    );

    const ticketIdInput = document.getElementById("ticketId");

    let activeTicketId = null;
    let permissions = null;
    let generation = 0;
    let isPosting = false;
    let isLoading = false;

    async function request(url, options = {}) {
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

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(
                data.message || "Request failed."
            );
        }

        return data;
    }

    function showMessage(text, type = "success") {
        message.textContent = text;

        message.className = type === "error"
            ? "comment-message error"
            : "comment-message";
    }

    function getInitials(name) {
        return String(name || "Unknown User")
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map(word => word.charAt(0))
            .join("")
            .toUpperCase();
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

    function updateCharacterCount() {
        characterCount.textContent = input.value.length;
    }

    function updateVisibility() {
        const isInternal =
            visibility.value === "internal";

        internalNotice.hidden =
            !isInternal ||
            !permissions?.canPostInternal;

        sendButton.textContent = "";

        const icon = document.createElement("i");

        icon.className = isInternal
            ? "fa-solid fa-lock"
            : "fa-solid fa-paper-plane";

        sendButton.append(
            icon,
            document.createTextNode(
                isInternal
                    ? " Add Internal Note"
                    : " Send Comment"
            )
        );
    }

    function updateControls() {
        refreshButton.disabled =
            isLoading || isPosting;

        sendButton.disabled =
            isLoading ||
            isPosting ||
            !permissions?.canComment;

        input.disabled = isPosting;
        visibility.disabled = isPosting;
    }

    function renderEmpty(
        title = "No comments yet",
        description = "Start a conversation about this ticket."
    ) {
        list.replaceChildren();

        const container = document.createElement("div");
        const icon = document.createElement("i");
        const heading = document.createElement("h4");
        const text = document.createElement("p");

        container.className = "comments-empty";
        icon.className = "fa-regular fa-comments";

        heading.textContent = title;
        text.textContent = description;

        container.append(
            icon,
            heading,
            text
        );

        list.appendChild(container);
    }

    function createCommentElement(comment) {
        const item = document.createElement("div");
        const avatar = document.createElement("div");
        const content = document.createElement("div");
        const meta = document.createElement("div");
        const author = document.createElement("span");
        const role = document.createElement("span");
        const date = document.createElement("span");
        const bubble = document.createElement("div");
        const text = document.createElement("p");

        const validRoles = [
            "admin",
            "technician",
            "employee"
        ];

        const safeRole = validRoles.includes(comment.role)
            ? comment.role
            : "employee";

        item.className = "comment-item";

        avatar.className =
            `comment-avatar ${safeRole}`;

        avatar.textContent =
            getInitials(comment.full_name);

        content.className = "comment-content";
        meta.className = "comment-meta";

        author.className = "comment-author";

        author.textContent =
            comment.full_name || "Unknown User";

        role.className =
            `comment-role ${safeRole}`;

        role.textContent = safeRole;

        date.className = "comment-date";

        date.textContent =
            formatDate(comment.created_at);

        bubble.className = comment.is_internal
            ? "comment-bubble internal"
            : "comment-bubble";

        text.className = "comment-text";
        text.textContent = comment.comment;

        meta.append(
            author,
            role,
            date
        );

        if (comment.is_internal) {
            const internalLabel =
                document.createElement("div");

            const lockIcon =
                document.createElement("i");

            internalLabel.className = "internal-label";
            lockIcon.className = "fa-solid fa-lock";

            internalLabel.append(
                lockIcon,
                document.createTextNode(
                    "Internal IT note"
                )
            );

            bubble.appendChild(internalLabel);
        }

        bubble.appendChild(text);

        content.append(
            meta,
            bubble
        );

        item.append(
            avatar,
            content
        );

        return item;
    }

    function renderComments(comments) {
        list.replaceChildren();

        count.textContent =
            `${comments.length} visible comment${
                comments.length === 1 ? "" : "s"
            }`;

        if (!comments.length) {
            renderEmpty(
                "No comments yet",
                permissions?.canComment
                    ? "Start a conversation about this ticket."
                    : "No conversation history is available."
            );

            return;
        }

        comments.forEach(comment => {
            list.appendChild(
                createCommentElement(comment)
            );
        });

        list.scrollTop = list.scrollHeight;
    }

    function configurePermissions(data) {
        permissions = data;

        composer.hidden =
            !permissions.canComment;

        closedNotice.hidden =
            permissions.canComment;

        const internalOption =
            visibility.querySelector(
                'option[value="internal"]'
            );

        internalOption.hidden =
            !permissions.canPostInternal;

        internalOption.disabled =
            !permissions.canPostInternal;

        if (!permissions.canPostInternal) {
            visibility.value = "public";
        }

        updateVisibility();
        updateControls();
    }

    function isCurrent(ticketId, token) {
        return (
            modal.open &&
            activeTicketId === ticketId &&
            ticketIdInput.value === String(ticketId) &&
            generation === token
        );
    }

    async function loadComments(
        ticketId,
        token = generation
    ) {
        if (
            !ticketId ||
            !isCurrent(ticketId, token)
        ) {
            return false;
        }

        isLoading = true;

        updateControls();

        try {
            const data = await request(
                `/api/tickets/${ticketId}/comments`
            );

            if (!isCurrent(ticketId, token)) {
                return false;
            }

            configurePermissions(
                data.permissions
            );

            renderComments(data.comments);

            return true;

        } catch (error) {
            if (!isCurrent(ticketId, token)) {
                return false;
            }

            permissions = null;

            composer.hidden = true;
            closedNotice.hidden = true;

            count.textContent =
                "Unable to load conversation";

            renderEmpty(
                "Conversation unavailable",
                "Refresh the conversation to try again."
            );

            showMessage(
                error.message,
                "error"
            );

            return false;

        } finally {
            if (isCurrent(ticketId, token)) {
                isLoading = false;
                updateControls();
            }
        }
    }

    function resetConversation() {
        generation++;

        activeTicketId = null;
        permissions = null;
        isPosting = false;
        isLoading = false;

        section.hidden = true;
        composer.hidden = true;
        closedNotice.hidden = true;
        internalNotice.hidden = true;

        input.value = "";
        visibility.value = "public";

        count.textContent = "Loading conversation...";

        list.replaceChildren();

        updateCharacterCount();
        showMessage("");
        updateControls();
    }

    async function openConversation(ticketId) {
        resetConversation();

        activeTicketId = String(ticketId);

        const token = generation;

        section.hidden = false;

        renderEmpty(
            "Loading conversation",
            "Retrieving ticket comments..."
        );

        await loadComments(
            activeTicketId,
            token
        );
    }

    async function postComment() {
        if (
            !activeTicketId ||
            isPosting ||
            isLoading ||
            !permissions?.canComment
        ) {
            return;
        }

        const text = input.value.trim();

        const isInternal =
            visibility.value === "internal";

        if (!text || text.length > 3000) {
            showMessage(
                "Enter a comment of up to 3000 characters.",
                "error"
            );

            return;
        }

        if (
            isInternal &&
            !permissions.canPostInternal
        ) {
            showMessage(
                "You cannot create internal IT notes.",
                "error"
            );

            return;
        }

        const ticketId = activeTicketId;
        const token = generation;

        isPosting = true;

        showMessage("");
        updateControls();

        sendButton.textContent = "Sending...";

        try {
            const data = await request(
                `/api/tickets/${ticketId}/comments`,
                {
                    method: "POST",

                    body: JSON.stringify({
                        comment: text,
                        is_internal: isInternal
                    })
                }
            );

            if (!isCurrent(ticketId, token)) {
                return;
            }

            input.value = "";
            visibility.value = "public";

            updateCharacterCount();
            updateVisibility();

            const refreshed = await loadComments(
                ticketId,
                token
            );

            if (!isCurrent(ticketId, token)) {
                return;
            }

            showMessage(
                refreshed
                    ? data.message
                    : "Comment saved. Refresh the conversation to view it."
            );

        } catch (error) {
            if (!isCurrent(ticketId, token)) {
                return;
            }

            showMessage(
                error.message,
                "error"
            );

        } finally {
            if (isCurrent(ticketId, token)) {
                isPosting = false;

                updateVisibility();
                updateControls();
            }
        }
    }

    input.addEventListener(
        "input",
        updateCharacterCount
    );

    visibility.addEventListener(
        "change",
        updateVisibility
    );

    sendButton.addEventListener(
        "click",
        postComment
    );

    refreshButton.addEventListener(
        "click",
        async () => {
            if (isPosting || isLoading) return;

            showMessage("");

            await loadComments(activeTicketId);
        }
    );

    function synchronizeConversation() {
        if (!modal.open) {
            resetConversation();
            return;
        }

        const ticketId = ticketIdInput.value;

        if (!ticketId) {
            resetConversation();
            return;
        }

        if (ticketId !== activeTicketId) {
            openConversation(ticketId);
        }
    }

    const observer = new MutationObserver(() => {
        synchronizeConversation();
    });

    observer.observe(modal, {
        attributes: true,
        attributeFilter: ["open"]
    });

    synchronizeConversation();
})();
