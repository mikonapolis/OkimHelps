BEGIN;

CREATE TABLE IF NOT EXISTS knowledge_articles (
    article_id SERIAL PRIMARY KEY,

    title VARCHAR(200) NOT NULL,

    summary VARCHAR(500) NOT NULL,

    content TEXT NOT NULL,

    category_id INTEGER NOT NULL
        REFERENCES categories(category_id),

    author_id INTEGER NOT NULL
        REFERENCES users(user_id),

    status VARCHAR(20) NOT NULL DEFAULT 'draft',

    views INTEGER NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL
        DEFAULT CURRENT_TIMESTAMP,

    updated_at TIMESTAMPTZ NOT NULL
        DEFAULT CURRENT_TIMESTAMP,

    published_at TIMESTAMPTZ,

    CHECK (status IN ('draft', 'published')),

    CHECK (views >= 0)
);

CREATE TABLE IF NOT EXISTS article_votes (
    vote_id SERIAL PRIMARY KEY,

    article_id INTEGER NOT NULL
        REFERENCES knowledge_articles(article_id)
        ON DELETE CASCADE,

    user_id INTEGER NOT NULL
        REFERENCES users(user_id)
        ON DELETE CASCADE,

    is_helpful BOOLEAN NOT NULL,

    created_at TIMESTAMPTZ NOT NULL
        DEFAULT CURRENT_TIMESTAMP,

    updated_at TIMESTAMPTZ NOT NULL
        DEFAULT CURRENT_TIMESTAMP,

    UNIQUE (article_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_knowledge_category
ON knowledge_articles(category_id);

CREATE INDEX IF NOT EXISTS idx_knowledge_status
ON knowledge_articles(status);

CREATE INDEX IF NOT EXISTS idx_knowledge_author
ON knowledge_articles(author_id);

CREATE INDEX IF NOT EXISTS idx_knowledge_popular
ON knowledge_articles(views DESC)
WHERE status = 'published';

CREATE INDEX IF NOT EXISTS idx_article_votes_user
ON article_votes(user_id);

COMMIT;