(() => {
    const byId = id => document.getElementById(id);

    const menuToggle = byId("menuToggle");
    const mobileView = window.matchMedia("(max-width: 900px)");

    const searchInput = byId("searchInput");
    const categoryFilter = byId("categoryFilter");
    const statusFilter = byId("statusFilter");
    const sortFilter = byId("sortFilter");
    const pageSize = byId("pageSize");

    const articleModal = byId("articleModal");
    const editorModal = byId("editorModal");
    const articleForm = byId("articleForm");

    const articleSummary = byId("articleSummary");
    const articleContent = byId("articleContent");
    const articleStatus = byId("articleStatus");
    const articleCategory = byId("articleCategory");

    const articlesGrid = byId("articlesGrid");
    const popularArticles = byId("popularArticles");
    const categoryCards = byId("categoryCards");

    const helpfulButton = byId("helpfulButton");
    const unhelpfulButton = byId("unhelpfulButton");

    let categories = [];
    let currentArticle = null;
    let currentScope = "published";

    let currentPage = 1;
    let totalPages = 1;

    let searchTimer;
    let toastTimer;

    let listGeneration = 0;
    let readerGeneration = 0;
    let statsGeneration = 0;
    let categoriesGeneration = 0;

    let isOpening = false;
    let isSaving = false;
    let isVoting = false;

    const categoryIcons = {
        hardware: "fa-desktop",
        software: "fa-laptop-code",
        network: "fa-wifi",
        "account and access": "fa-key",
        email: "fa-envelope",
        printer: "fa-print",
        security: "fa-shield-halved",
        other: "fa-folder-open"
    };

    function canManage() {
        return ["admin", "technician"].includes(
            window.currentUser?.role
        );
    }

    function formatDate(value) {
        if (!value) return "Not available";

        return new Date(value).toLocaleDateString(
            "en-US",
            {
                month: "short",
                day: "numeric",
                year: "numeric"
            }
        );
    }

    function formatNumber(value) {
        return Number(value || 0).toLocaleString("en-US");
    }

    function getCategoryIcon(name) {
        const key = String(name || "").toLowerCase();

        return categoryIcons[key] || "fa-folder-open";
    }

    function createElement(tag, className, text) {
        const element = document.createElement(tag);

        if (className) {
            element.className = className;
        }

        if (text !== undefined) {
            element.textContent = text;
        }

        return element;
    }

    function createIcon(className) {
        const icon = createElement("i", className);

        icon.setAttribute("aria-hidden", "true");

        return icon;
    }

    function createMetric(iconClass, text, id) {
        const metric = createElement(
            "span",
            "knowledge-article-metric"
        );

        const label = createElement(
            "span",
            "",
            text
        );

        if (id) {
            label.id = id;
        }

        metric.append(
            createIcon(iconClass),
            label
        );

        return metric;
    }

    function createStatus(status) {
        const value = status === "published"
            ? "published"
            : "draft";

        return createElement(
            "span",
            `knowledge-status ${value}`,
            value
        );
    }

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

    function showEmpty(
        container,
        title,
        description,
        iconClass = "fa-regular fa-folder-open"
    ) {
        const empty = createElement(
            "div",
            "knowledge-empty"
        );

        empty.append(
            createIcon(iconClass),
            createElement("h4", "", title),
            createElement("p", "", description)
        );

        container.replaceChildren(empty);
    }

    function populateCategorySelect(
        select,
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

    function highlightCategories() {
        categoryCards.querySelectorAll(
            ".knowledge-category"
        ).forEach(button => {
            const active =
                button.dataset.category === categoryFilter.value;

            button.classList.toggle(
                "active",
                active
            );

            button.setAttribute(
                "aria-pressed",
                String(active)
            );
        });
    }

    function renderCategories() {
        categoryCards.replaceChildren();

        if (!categories.length) {
            showEmpty(
                categoryCards,
                "No categories available",
                "Knowledge base categories will appear here."
            );

            return;
        }

        categories.forEach(category => {
            const button = createElement(
                "button",
                "knowledge-category"
            );

            button.type = "button";

            button.dataset.category =
                String(category.category_id);

            const iconBox = createElement(
                "div",
                "knowledge-category-icon"
            );

            iconBox.appendChild(
                createIcon(
                    `fa-solid ${
                        getCategoryIcon(category.category_name)
                    }`
                )
            );

            const title = createElement(
                "strong",
                "",
                category.category_name
            );

            const count = createElement(
                "small",
                "",
                `${category.article_count} published article${
                    category.article_count === 1 ? "" : "s"
                }`
            );

            button.append(
                iconBox,
                title,
                count
            );

            button.addEventListener("click", () => {
                searchInput.value = "";

                setScope("published");

                categoryFilter.value =
                    String(category.category_id);

                applyFilters();

                byId("articleTabs").scrollIntoView({
                    behavior: "auto",
                    block: "nearest"
                });
            });

            categoryCards.appendChild(button);
        });

        highlightCategories();
    }

    async function loadCategories() {
        const token = ++categoriesGeneration;

        const data = await apiRequest(
            "/api/knowledge/categories"
        );

        if (token !== categoriesGeneration) return;

        categories = data.categories;

        populateCategorySelect(
            categoryFilter,
            "All categories"
        );

        populateCategorySelect(
            articleCategory,
            "Select category"
        );

        renderCategories();
    }

    function renderPopularArticles(articles) {
        popularArticles.replaceChildren();

        if (!articles.length) {
            showEmpty(
                popularArticles,
                "No published articles",
                "Popular articles will appear here."
            );

            return;
        }

        articles.forEach(article => {
            const button = createElement(
                "button",
                "popular-article"
            );

            button.type = "button";

            const iconBox = createElement(
                "div",
                "popular-article-icon"
            );

            iconBox.appendChild(
                createIcon("fa-regular fa-file-lines")
            );

            const info = createElement(
                "div",
                "popular-article-info"
            );

            info.append(
                createElement(
                    "strong",
                    "",
                    article.title
                ),

                createElement(
                    "small",
                    "",
                    `${formatNumber(article.views)} views`
                )
            );

            button.append(
                iconBox,
                info,
                createIcon(
                    "fa-solid fa-chevron-right popular-chevron"
                )
            );

            button.addEventListener(
                "click",
                () => openArticle(article.article_id)
            );

            popularArticles.appendChild(button);
        });
    }

    async function loadStats() {
        const token = ++statsGeneration;

        const data = await apiRequest(
            "/api/knowledge/stats"
        );

        if (token !== statsGeneration) return;

        const stats = data.stats;

        byId("publishedArticles").textContent =
            formatNumber(stats.published_articles);

        byId("totalViews").textContent =
            formatNumber(stats.total_views);

        byId("activeCategories").textContent =
            formatNumber(stats.active_categories);

        byId("draftArticles").textContent =
            formatNumber(stats.draft_articles);

        renderPopularArticles(
            data.popularArticles
        );
    }

    function createArticleCard(article) {
        const card = createElement(
            "article",
            "knowledge-article-card"
        );

        const header = createElement(
            "div",
            "knowledge-article-header"
        );

        const category = createElement(
            "span",
            "knowledge-category-label"
        );

        category.append(
            createIcon(
                `fa-solid ${
                    getCategoryIcon(article.category_name)
                }`
            ),

            document.createTextNode(
                article.category_name
            )
        );

        header.append(
            category,
            createStatus(article.status)
        );

        const title = createElement(
            "button",
            "knowledge-article-title",
            article.title
        );

        title.type = "button";

        title.addEventListener(
            "click",
            () => openArticle(article.article_id)
        );

        const summary = createElement(
            "p",
            "knowledge-article-summary",
            article.summary
        );

        const author = createElement(
            "p",
            "knowledge-article-author",
            `By ${article.author_name} · Updated ${
                formatDate(article.updated_at)
            }`
        );

        const footer = createElement(
            "div",
            "knowledge-article-footer"
        );

        footer.append(
            createMetric(
                "fa-regular fa-eye",
                formatNumber(article.views)
            ),

            createMetric(
                "fa-regular fa-thumbs-up",
                formatNumber(article.helpful_count)
            )
        );

        const actions = createElement(
            "div",
            "knowledge-card-actions"
        );

        if (article.can_edit && canManage()) {
            const edit = createElement(
                "button",
                "action-button edit"
            );

            edit.type = "button";
            edit.title = "Edit article";

            edit.setAttribute(
                "aria-label",
                `Edit ${article.title}`
            );

            edit.appendChild(
                createIcon("fa-solid fa-pen-to-square")
            );

            edit.addEventListener(
                "click",
                () => openEditor(article.article_id)
            );

            actions.appendChild(edit);
        }

        const read = createElement(
            "button",
            "knowledge-read-button",
            "Read "
        );

        read.type = "button";

        read.appendChild(
            createIcon("fa-solid fa-arrow-right")
        );

        read.addEventListener(
            "click",
            () => openArticle(article.article_id)
        );

        actions.appendChild(read);

        footer.appendChild(actions);

        card.append(
            header,
            title,
            summary,
            author,
            footer
        );

        return card;
    }

    function renderArticles(articles) {
        articlesGrid.replaceChildren();

        if (!articles.length) {
            showEmpty(
                articlesGrid,
                "No articles found",
                "Try a different search or reset your filters.",
                "fa-solid fa-magnifying-glass"
            );

            return;
        }

        articles.forEach(article => {
            articlesGrid.appendChild(
                createArticleCard(article)
            );
        });
    }

    function buildQuery() {
        return new URLSearchParams({
            search: searchInput.value.trim(),
            category: categoryFilter.value,
            status: statusFilter.value,
            sort: sortFilter.value,
            scope: currentScope,
            page: String(currentPage),
            limit: pageSize.value
        }).toString();
    }

    function updateFilterIndicator() {
        const filters = [
            searchInput.value.trim(),
            categoryFilter.value,
            statusFilter.value
        ].filter(Boolean).length;

        const labels = {
            published: "Published articles",
            mine: "My articles",
            manage: "Manage articles"
        };

        byId("filterIndicator").textContent =
            filters
                ? `${labels[currentScope]} · ${filters} active filter${
                    filters === 1 ? "" : "s"
                }`
                : `Showing ${labels[currentScope].toLowerCase()}`;

        highlightCategories();
    }

    function createPageButton(page) {
        const button = createElement(
            "button",
            "pagination-button",
            page
        );

        button.type = "button";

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
            loadArticles();
        });

        return button;
    }

    function renderPagination(pagination) {
        currentPage = pagination.page;
        totalPages = pagination.totalPages;

        const start = pagination.total === 0
            ? 0
            : (currentPage - 1) * pagination.limit + 1;

        const end = Math.min(
            currentPage * pagination.limit,
            pagination.total
        );

        byId("articleCount").textContent =
            `${pagination.total} article${
                pagination.total === 1 ? "" : "s"
            } found`;

        byId("paginationText").textContent =
            `Showing ${start}–${end} of ${
                pagination.total
            } articles`;

        byId("previousPage").disabled =
            !pagination.hasPreviousPage;

        byId("nextPage").disabled =
            !pagination.hasNextPage;

        const numbers = byId("pageNumbers");

        numbers.replaceChildren();

        const pages = Array.from(
            new Set([
                1,
                currentPage - 1,
                currentPage,
                currentPage + 1,
                totalPages
            ])
        ).filter(
            page => page >= 1 && page <= totalPages
        ).sort(
            (a, b) => a - b
        );

        let last = 0;

        pages.forEach(page => {
            if (last && page - last > 1) {
                numbers.appendChild(
                    createElement(
                        "span",
                        "pagination-ellipsis",
                        "…"
                    )
                );
            }

            numbers.appendChild(
                createPageButton(page)
            );

            last = page;
        });
    }

    async function loadArticles() {
        if (!window.currentUser) return;

        const token = ++listGeneration;

        try {
            const data = await apiRequest(
                `/api/knowledge/articles?${buildQuery()}`
            );

            if (token !== listGeneration) return;

            renderArticles(data.articles);

            renderPagination(data.pagination);

            updateFilterIndicator();

        } catch (error) {
            if (token !== listGeneration) return;

            byId("articleCount").textContent =
                "Unable to retrieve articles";

            byId("paginationText").textContent =
                "Unable to load pagination";

            byId("previousPage").disabled = true;
            byId("nextPage").disabled = true;

            byId("pageNumbers").replaceChildren();

            showEmpty(
                articlesGrid,
                "Unable to load articles",
                error.message
            );

            showToast(error.message, "error");
        }
    }

    async function refreshWorkspace() {
        const results = await Promise.allSettled([
            loadCategories(),
            loadStats()
        ]);

        results.forEach(result => {
            if (result.status === "rejected") {
                showToast(
                    result.reason.message,
                    "error"
                );
            }
        });

        await loadArticles();
    }

    function applyFilters() {
        clearTimeout(searchTimer);

        currentPage = 1;

        loadArticles();
    }

    function setScope(scope) {
        const allowedScopes = [
            "published",
            "mine",
            "manage"
        ];

        if (!allowedScopes.includes(scope)) {
            return;
        }

        if (
            scope !== "published" &&
            !canManage()
        ) {
            return;
        }

        currentScope = scope;

        statusFilter.value = "";

        byId("statusFilterGroup").hidden =
            scope === "published";

        document.querySelectorAll(
            ".knowledge-tab"
        ).forEach(button => {
            const active =
                button.dataset.scope === scope;

            button.classList.toggle(
                "active",
                active
            );

            button.setAttribute(
                "aria-pressed",
                String(active)
            );
        });
    }

    document.querySelectorAll(
        ".knowledge-tab"
    ).forEach(button => {
        button.addEventListener("click", () => {
            setScope(button.dataset.scope);
            applyFilters();
        });
    });

    searchInput.addEventListener("input", () => {
        clearTimeout(searchTimer);

        listGeneration++;

        searchTimer = setTimeout(
            applyFilters,
            350
        );
    });

    searchInput.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            applyFilters();
        }
    });

    byId("searchButton").addEventListener(
        "click",
        applyFilters
    );

    [
        categoryFilter,
        statusFilter,
        sortFilter,
        pageSize
    ].forEach(element => {
        element.addEventListener(
            "change",
            applyFilters
        );
    });

    byId("allCategoriesButton").addEventListener(
        "click",
        () => {
            categoryFilter.value = "";
            applyFilters();
        }
    );

    byId("resetFilters").addEventListener(
        "click",
        () => {
            searchInput.value = "";
            categoryFilter.value = "";
            statusFilter.value = "";
            sortFilter.value = "newest";
            pageSize.value = "6";

            applyFilters();
        }
    );

    byId("refreshButton").addEventListener(
        "click",
        refreshWorkspace
    );

    byId("previousPage").addEventListener(
        "click",
        () => {
            if (currentPage > 1) {
                currentPage--;
                loadArticles();
            }
        }
    );

    byId("nextPage").addEventListener(
        "click",
        () => {
            if (currentPage < totalPages) {
                currentPage++;
                loadArticles();
            }
        }
    );

    function configureVoting(article) {
        const published =
            article.status === "published";

        byId("articleFeedback").hidden =
            !published;

        [
            [helpfulButton, true],
            [unhelpfulButton, false]
        ].forEach(([button, value]) => {
            const selected =
                article.my_vote === value;

            button.classList.toggle(
                "selected",
                selected
            );

            button.setAttribute(
                "aria-pressed",
                String(selected)
            );

            button.disabled =
                isVoting || !published;
        });
    }

    function renderReader(article) {
        const reader = byId("articleReader");

        const heading = createElement(
            "div",
            "knowledge-reader-heading"
        );

        const header = createElement(
            "div",
            "knowledge-article-header"
        );

        header.append(
            createElement(
                "span",
                "knowledge-category-label",
                article.category_name
            ),

            createStatus(article.status)
        );

        const title = createElement(
            "h2",
            "",
            article.title
        );

        const meta = createElement(
            "div",
            "knowledge-reader-meta"
        );

        meta.append(
            createMetric(
                "fa-regular fa-user",
                article.author_name
            ),

            createMetric(
                "fa-regular fa-calendar",
                formatDate(article.updated_at)
            ),

            createMetric(
                "fa-regular fa-eye",
                `${formatNumber(article.views)} views`,
                "readerViewCount"
            ),

            createMetric(
                "fa-regular fa-thumbs-up",
                `${formatNumber(article.helpful_count)} helpful`,
                "readerHelpfulCount"
            ),

            createMetric(
                "fa-regular fa-thumbs-down",
                `${formatNumber(article.unhelpful_count)} unhelpful`,
                "readerUnhelpfulCount"
            )
        );

        heading.append(
            header,
            title,
            meta
        );

        const summary = createElement(
            "p",
            "knowledge-reader-summary",
            article.summary
        );

        const content = createElement(
            "div",
            "knowledge-reader-content",
            article.content
        );

        reader.replaceChildren(
            heading,
            summary,
            content
        );

        byId("editArticleButton").hidden =
            !article.can_edit || !canManage();

        byId("feedbackMessage").textContent = "";

        configureVoting(article);
    }

    function isCurrentReader(id, token) {
        return (
            articleModal.open &&
            currentArticle?.article_id === id &&
            readerGeneration === token
        );
    }

    async function openArticle(id) {
        if (
            isOpening ||
            isSaving ||
            isVoting ||
            editorModal.open ||
            articleModal.open
        ) {
            return;
        }

        isOpening = true;

        const token = ++readerGeneration;

        try {
            const data = await apiRequest(
                `/api/knowledge/articles/${id}`
            );

            if (token !== readerGeneration) return;

            currentArticle = data.article;

            renderReader(currentArticle);

            articleModal.showModal();

            articleModal.scrollTop = 0;

        } catch (error) {
            showToast(error.message, "error");

            return;

        } finally {
            isOpening = false;
        }

        if (
            currentArticle?.status !== "published"
        ) {
            return;
        }

        try {
            const data = await apiRequest(
                `/api/knowledge/articles/${id}/view`,
                {
                    method: "POST",
                    body: JSON.stringify({})
                }
            );

            if (isCurrentReader(id, token)) {
                currentArticle.views = data.views;

                byId("readerViewCount").textContent =
                    `${formatNumber(data.views)} views`;
            }

            await Promise.allSettled([
                loadStats(),
                loadArticles()
            ]);

        } catch (error) {
            console.error(error.message);
        }
    }

    function resetReader() {
        readerGeneration++;

        currentArticle = null;

        byId("articleReader").replaceChildren();

        byId("articleFeedback").hidden = true;
        byId("editArticleButton").hidden = true;

        byId("feedbackMessage").textContent = "";
    }

    function closeArticle() {
        if (isVoting) return;

        if (articleModal.open) {
            articleModal.close();
        }

        resetReader();
    }

    async function voteArticle(isHelpful) {
        if (
            !currentArticle ||
            isVoting ||
            currentArticle.status !== "published"
        ) {
            return;
        }

        const id = currentArticle.article_id;
        const token = readerGeneration;

        isVoting = true;

        configureVoting(currentArticle);

        const message = byId("feedbackMessage");

        message.textContent = "";
        message.className = "knowledge-message";

        try {
            const data = await apiRequest(
                `/api/knowledge/articles/${id}/vote`,
                {
                    method: "PUT",

                    body: JSON.stringify({
                        is_helpful: isHelpful
                    })
                }
            );

            if (!isCurrentReader(id, token)) {
                return;
            }

            Object.assign(
                currentArticle,
                data.feedback
            );

            byId("readerHelpfulCount").textContent =
                `${formatNumber(
                    currentArticle.helpful_count
                )} helpful`;

            byId("readerUnhelpfulCount").textContent =
                `${formatNumber(
                    currentArticle.unhelpful_count
                )} unhelpful`;

            message.textContent = data.message;

            await Promise.allSettled([
                loadArticles(),
                loadStats()
            ]);

        } catch (error) {
            if (!isCurrentReader(id, token)) {
                return;
            }

            message.textContent = error.message;
            message.className = "knowledge-message error";

        } finally {
            isVoting = false;

            if (isCurrentReader(id, token)) {
                configureVoting(currentArticle);
            }
        }
    }

    helpfulButton.addEventListener(
        "click",
        () => voteArticle(true)
    );

    unhelpfulButton.addEventListener(
        "click",
        () => voteArticle(false)
    );

    byId("closeArticle").addEventListener(
        "click",
        closeArticle
    );

    byId("closeArticleFooter").addEventListener(
        "click",
        closeArticle
    );

    articleModal.addEventListener("cancel", event => {
        if (isVoting) {
            event.preventDefault();
        }
    });

    articleModal.addEventListener("close", () => {
        if (!articleModal.open) {
            resetReader();
        }
    });

    function updateCharacterCounts() {
        byId("summaryCount").textContent =
            articleSummary.value.length;

        byId("contentCount").textContent =
            articleContent.value.length;
    }

    function updatePublicationNotice() {
        const published =
            articleStatus.value === "published";

        byId("publicationNotice").textContent =
            published
                ? "Published articles are visible to all authenticated HelpDesk Pro users. Do not include passwords, confidential information or personal data."
                : "Draft articles are visible only to administrators and authorized authors.";

        byId("saveArticleButton").textContent =
            published
                ? "Publish Article"
                : "Save Draft";
    }

    articleSummary.addEventListener(
        "input",
        updateCharacterCounts
    );

    articleContent.addEventListener(
        "input",
        updateCharacterCounts
    );

    articleStatus.addEventListener(
        "change",
        updatePublicationNotice
    );

    async function openEditor(id = null) {
        if (
            !canManage() ||
            isSaving ||
            isOpening ||
            isVoting ||
            editorModal.open
        ) {
            return;
        }

        isOpening = true;

        try {
            if (!categories.length) {
                await loadCategories();
            }

            let article = null;

            if (id) {
                const data = await apiRequest(
                    `/api/knowledge/articles/${id}`
                );

                article = data.article;

                if (!article.can_edit) {
                    throw new Error(
                        "You do not have permission to edit this article."
                    );
                }
            }

            if (articleModal.open) {
                closeArticle();
            }

            articleForm.reset();

            byId("editorError").textContent = "";

            byId("articleId").value =
                article?.article_id || "";

            byId("editorTitle").textContent =
                article
                    ? "Edit knowledge article"
                    : "Create new article";

            byId("articleTitle").value =
                article?.title || "";

            articleSummary.value =
                article?.summary || "";

            articleContent.value =
                article?.content || "";

            articleCategory.value =
                article?.category_id || "";

            articleStatus.value =
                article?.status || "draft";

            updateCharacterCounts();

            updatePublicationNotice();

            editorModal.showModal();

            editorModal.scrollTop = 0;

        } catch (error) {
            showToast(error.message, "error");

        } finally {
            isOpening = false;
        }
    }

    function closeEditor() {
        if (isSaving) return;

        if (editorModal.open) {
            editorModal.close();
        }

        articleForm.reset();

        byId("editorError").textContent = "";

        updateCharacterCounts();
        updatePublicationNotice();
    }

    articleForm.addEventListener(
        "submit",
        async event => {
            event.preventDefault();

            if (isSaving || !canManage()) {
                return;
            }

            const id = byId("articleId").value;

            const payload = {
                title: byId("articleTitle").value.trim(),
                summary: articleSummary.value.trim(),
                content: articleContent.value.trim(),
                category_id: Number(articleCategory.value),
                status: articleStatus.value
            };

            const errorElement =
                byId("editorError");

            errorElement.textContent = "";

            if (
                !payload.title ||
                !payload.summary ||
                !payload.content ||
                !payload.category_id
            ) {
                errorElement.textContent =
                    "Complete all required article fields.";

                return;
            }

            const button = byId("saveArticleButton");

            isSaving = true;

            button.disabled = true;
            button.textContent = "Saving...";

            try {
                const data = await apiRequest(
                    id
                        ? `/api/knowledge/articles/${id}`
                        : "/api/knowledge/articles",

                    {
                        method: id ? "PUT" : "POST",

                        body: JSON.stringify(payload)
                    }
                );

                isSaving = false;

                closeEditor();

                showToast(data.message);

                setScope(
                    payload.status === "draft"
                        ? "mine"
                        : "published"
                );

                if (
                    id &&
                    payload.status === "draft" &&
                    window.currentUser.role === "admin" &&
                    data.article.author_id !==
                        window.currentUser.user_id
                ) {
                    setScope("manage");
                }

                searchInput.value = "";
                categoryFilter.value = "";
                statusFilter.value = "";
                sortFilter.value = "updated";

                currentPage = 1;

                await refreshWorkspace();

            } catch (error) {
                errorElement.textContent =
                    error.message;

            } finally {
                isSaving = false;

                button.disabled = false;

                updatePublicationNotice();
            }
        }
    );

    byId("newArticleButton").addEventListener(
        "click",
        () => openEditor()
    );

    byId("editArticleButton").addEventListener(
        "click",
        () => {
            if (currentArticle) {
                openEditor(currentArticle.article_id);
            }
        }
    );

    byId("closeEditor").addEventListener(
        "click",
        closeEditor
    );

    byId("cancelEditor").addEventListener(
        "click",
        closeEditor
    );

    editorModal.addEventListener(
        "cancel",
        event => {
            if (isSaving) {
                event.preventDefault();
            }
        }
    );

    editorModal.addEventListener("close", () => {
        if (!editorModal.open) {
            articleForm.reset();

            byId("editorError").textContent = "";

            updateCharacterCounts();

            updatePublicationNotice();
        }
    });

    function configureRole(user) {
        const staff = [
            "admin",
            "technician"
        ].includes(user.role);

        byId("newArticleButton").hidden =
            !staff;

        byId("draftStat").hidden =
            !staff;

        document.querySelector(
            '[data-scope="mine"]'
        ).hidden = !staff;

        document.querySelector(
            '[data-scope="manage"]'
        ).hidden = user.role !== "admin";

        setScope("published");
    }

    async function initializePage() {
        const user = await window.helpdeskSession;

        if (!user) return;

        configureRole(user);

        showEmpty(
            articlesGrid,
            "Loading articles",
            "Retrieving knowledge base articles..."
        );

        await refreshWorkspace();
    }

    initializePage();
})();