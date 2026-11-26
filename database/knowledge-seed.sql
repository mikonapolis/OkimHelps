
WITH article_data (
    category_name,
    title,
    summary,
    content
) AS (
    VALUES

    (
        'Network',
        'How to troubleshoot Wi-Fi connectivity',
        'Basic troubleshooting steps for computers that cannot connect to a wireless network.',
        E'1. Confirm that Wi-Fi is enabled on your computer.\n\n2. Check that airplane mode is disabled.\n\n3. Verify that you selected the correct authorized wireless network.\n\n4. Disconnect and reconnect to the network.\n\n5. Restart your computer.\n\n6. Check whether other authorized devices are experiencing the same issue.\n\n7. If the problem persists, submit a Network support ticket.'
    ),

    (
        'Hardware',
        'How to troubleshoot an unresponsive computer',
        'Basic checks to perform when a computer becomes unresponsive.',
        E'1. Check whether the computer is connected to power.\n\n2. Check that the monitor is switched on.\n\n3. Wait briefly to allow any running applications to respond.\n\n4. If possible, save your work before restarting.\n\n5. Use the normal Windows restart option when available.\n\n6. Contact IT support if the problem continues.'
    ),

    (
        'Software',
        'How to troubleshoot an application that keeps crashing',
        'Resolve common application stability and performance problems.',
        E'1. Save your work whenever possible.\n\n2. Close the affected application.\n\n3. Restart the application.\n\n4. Restart your computer if necessary.\n\n5. Check whether approved application updates are available.\n\n6. Record the application name and any error messages.\n\n7. Submit a Software support ticket if the issue persists.'
    ),

    (
        'Account and Access',
        'How to request an account password reset',
        'Learn how to recover access to your organizational account.',
        E'1. Navigate to your organization''s official sign-in page.\n\n2. Select the approved password recovery option if available.\n\n3. Complete the required identity verification process.\n\n4. If recovery is unavailable, contact authorized IT support.\n\n5. Never include your existing password in a support ticket.\n\n6. Use a strong and unique password when your account is reset.'
    ),

    (
        'Email',
        'How to troubleshoot Outlook email synchronization',
        'Basic checks for email messages that are not updating.',
        E'1. Verify that your computer has an internet connection.\n\n2. Check whether Outlook is working offline.\n\n3. Use the available send and receive option.\n\n4. Restart Outlook.\n\n5. Check for service notifications from your IT department.\n\n6. Submit an Email support ticket if synchronization continues to fail.'
    ),

    (
        'Security',
        'How to identify and report suspicious emails',
        'Recognize potentially fraudulent emails and report them safely.',
        E'1. Check the sender''s complete email address.\n\n2. Be cautious of unexpected requests for credentials or payments.\n\n3. Avoid opening unexpected attachments or selecting suspicious links.\n\n4. Verify unusual requests through an independent trusted communication channel.\n\n5. Report suspicious messages through your organization''s approved reporting process.\n\n6. Contact IT support if you believe your account may be affected.'
    )
)

INSERT INTO knowledge_articles (
    title,
    summary,
    content,
    category_id,
    author_id,
    status,
    published_at
)
SELECT
    a.title,
    a.summary,
    a.content,
    c.category_id,
    u.user_id,
    'published',
    CURRENT_TIMESTAMP

FROM article_data a

JOIN categories c
    ON LOWER(c.category_name) =
        LOWER(a.category_name)

CROSS JOIN (
    SELECT user_id
    FROM users
    WHERE role = 'admin'
        AND is_active = TRUE
    ORDER BY user_id
    LIMIT 1
) u

WHERE NOT EXISTS (
    SELECT 1
    FROM knowledge_articles k
    WHERE LOWER(k.title) = LOWER(a.title)
);
