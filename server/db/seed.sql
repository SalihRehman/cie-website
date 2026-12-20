-- ============================================================================
-- CIE website demo seed data
-- 10 source items across all pipeline statuses, their drafts and an event log.
-- Run after schema.sql. Only demo rows (brand_id IS NULL) are touched:
-- they are deleted and re-inserted with fixed ids (source items 1..10,
-- drafts 1..6). Real brand data is never modified. Ids below 1000 are
-- reserved for demo rows; sequences are moved to >= 1000 at the end.
-- All sources are fictional; URLs use the reserved example.com domain.
-- ============================================================================

BEGIN;

DELETE FROM source_items WHERE brand_id IS NULL;  -- cascades to demo drafts + events

INSERT INTO source_items (id, title, url, source_name, content, status, category, relevance_score, created_at, updated_at) VALUES
-- 1..4: NEW
(1, 'Generative AI models cut first-draft time for marketing teams by 40%',
 'https://example.com/signal-weekly/generative-ai-first-drafts',
 'Signal Weekly',
 'A new benchmark of content operations found that teams using generative AI models for first drafts reduced drafting time by roughly 40 percent. The biggest gains came from structured briefs and brand guidelines fed to the model. Reviewers still edited most drafts, and teams that kept a human approval step reported fewer brand-voice issues. Automation of repetitive formatting tasks freed writers for strategy work.',
 'NEW', NULL, NULL, NOW() - INTERVAL '35 minutes', NOW() - INTERVAL '35 minutes'),

(2, 'LinkedIn engagement shifts toward document posts and native video',
 'https://example.com/feedline/linkedin-engagement-shift',
 'Feedline',
 'Analysis of thousands of company pages shows LinkedIn engagement moving toward document carousels and native video posts. Text-only posts still drive comments, but reach for posts with documents grew steadily over the last two quarters. Social teams are adjusting their content mix and testing shorter captions with clear calls to action to lift engagement in the feed.',
 'NEW', NULL, NULL, NOW() - INTERVAL '50 minutes', NOW() - INTERVAL '50 minutes'),

(3, 'New privacy regulation tightens consent rules for audience targeting',
 'https://example.com/compliance-desk/consent-rules-update',
 'Compliance Desk',
 'Regulators published updated guidance that tightens consent requirements for audience targeting in digital marketing. Brands must record explicit consent for profiling and make withdrawal as easy as opt-in. Privacy teams recommend auditing data flows, encryption of stored identifiers and clear retention policies ahead of the compliance deadline.',
 'NEW', NULL, NULL, NOW() - INTERVAL '1 hour 20 minutes', NOW() - INTERVAL '1 hour 20 minutes'),

(4, 'Quarterly survey: brands plan to double short-form video budgets',
 'https://example.com/growth-notes/video-budget-survey',
 'Growth Notes',
 'A quarterly industry survey of marketing leaders reports that many brands plan to double short-form video budgets next year. Respondents cited stronger engagement and lower production costs. The report also notes market consolidation among scheduling tools and rising demand for analytics that connect social output to revenue.',
 'NEW', NULL, NULL, NOW() - INTERVAL '2 hours', NOW() - INTERVAL '2 hours'),

-- 5..6: CLASSIFIED
(5, 'Open-source LLM release adds structured JSON output mode',
 'https://example.com/pipeline-digest/llm-json-output',
 'Pipeline Digest',
 'A new open-source LLM release introduces a structured JSON output mode that constrains model responses to a schema. Developers building automation pipelines say this reduces parsing failures and makes fallback handling simpler. The release also improves instruction following for classification tasks and ships with updated evaluation results.',
 'CLASSIFIED', 'AI & Machine Learning', 0.88, NOW() - INTERVAL '3 hours', NOW() - INTERVAL '2 hours 40 minutes'),

(6, 'How B2B teams build an always-on content strategy',
 'https://example.com/brandcraft/always-on-b2b-strategy',
 'Brandcraft Journal',
 'B2B marketing teams are moving from campaign bursts to an always-on content strategy. The approach pairs a steady publishing cadence with audience research and a clear brand voice. Teams map content to each stage of the funnel and reuse long-form pieces across channels to keep the brand visible between launches.',
 'CLASSIFIED', 'Marketing Strategy', 0.74, NOW() - INTERVAL '4 hours', NOW() - INTERVAL '3 hours 30 minutes'),

-- 7..8: GENERATED
(7, 'Instagram tests new carousel formats for business accounts',
 'https://example.com/feedline/instagram-carousel-test',
 'Feedline',
 'Instagram is testing new carousel formats for business accounts, including longer sequences and mixed media. Early results suggest higher engagement for educational carousels. Social teams should prepare visual templates, since every post on the platform requires media and text-only creative is not supported.',
 'GENERATED', 'Social Media Trends', 0.81, NOW() - INTERVAL '6 hours', NOW() - INTERVAL '5 hours'),

(8, 'Encryption best practices for storing third-party API tokens',
 'https://example.com/compliance-desk/encrypting-api-tokens',
 'Compliance Desk',
 'Security teams recommend encrypting third-party API tokens at rest with a dedicated key, rotating refresh tokens and restricting who can read decrypted values. Symmetric schemes such as Fernet are a common choice for application-level encryption. Audit logs and least-privilege access round out a compliance-ready setup.',
 'GENERATED', 'Security & Compliance', 0.69, NOW() - INTERVAL '8 hours', NOW() - INTERVAL '7 hours'),

-- 9..10: APPROVED
(9, 'Product teams adopt human-in-the-loop review for AI-written copy',
 'https://example.com/signal-weekly/human-in-the-loop-review',
 'Signal Weekly',
 'Product and marketing teams increasingly add a human-in-the-loop review step for AI-written copy. Automated quality checks score drafts against a rubric, and anything flagged goes to a reviewer before publishing. Teams report that the combination keeps output volume high while protecting brand voice and accuracy.',
 'APPROVED', 'AI & Machine Learning', 0.91, NOW() - INTERVAL '1 day', NOW() - INTERVAL '20 hours'),

(10, 'Industry report: social scheduling tools consolidate in 2026',
 'https://example.com/growth-notes/scheduling-tools-report',
 'Growth Notes',
 'A new industry report tracks consolidation in the social scheduling market, with several acquisitions over the past year. Buyers are prioritizing tools that combine publishing, approvals and analytics. The report expects further consolidation as budgets shift toward platforms that integrate content intelligence.',
 'APPROVED', 'Industry News', 0.63, NOW() - INTERVAL '1 day 4 hours', NOW() - INTERVAL '1 day 1 hour');

INSERT INTO generated_contents (id, source_item_id, platform, body, status, qc_score, qc_passed, created_at, updated_at) VALUES
(1, 7, 'instagram',
 E'Instagram tests new carousel formats for business accounts\n\nInstagram is testing new carousel formats for business accounts, including longer sequences and mixed media. Early results suggest higher engagement for educational carousels.\n\nRead more via the link in bio.\n\n#SocialMedia #ContentStrategy #Engagement',
 'NEEDS_REVIEW', 0.80, FALSE, NOW() - INTERVAL '5 hours', NOW() - INTERVAL '5 hours'),
(2, 7, 'linkedin',
 E'Instagram tests new carousel formats for business accounts\n\nInstagram is testing new carousel formats for business accounts, including longer sequences and mixed media. Early results suggest higher engagement for educational carousels.\n\nWhy it matters: platform formats change fast, and the brands that adapt early win the feed.\n\nWhat is your take? Share your thoughts below.\n\n#SocialMedia #ContentStrategy #Engagement',
 'DRAFT', 1.00, TRUE, NOW() - INTERVAL '4 hours 50 minutes', NOW() - INTERVAL '4 hours 50 minutes'),
(3, 8, 'x',
 'Encryption best practices for storing third-party API tokens — Security teams recommend encrypting third-party API tokens at rest with a dedicated key, rotating refresh tokens and restricting who can read decrypted values. #Security',
 'DRAFT', 1.00, TRUE, NOW() - INTERVAL '7 hours', NOW() - INTERVAL '7 hours'),
(4, 9, 'linkedin',
 E'Product teams adopt human-in-the-loop review for AI-written copy\n\nProduct and marketing teams increasingly add a human-in-the-loop review step for AI-written copy. Automated quality checks score drafts against a rubric, and anything flagged goes to a reviewer before publishing.\n\nWhy it matters: teams that adopt AI responsibly ship more content with less manual effort.\n\nWhat is your take? Share your thoughts below.\n\n#AI #MachineLearning #GenAI',
 'PUBLISHED', 1.00, TRUE, NOW() - INTERVAL '22 hours', NOW() - INTERVAL '18 hours'),
(5, 9, 'x',
 'Product teams adopt human-in-the-loop review for AI-written copy — Automated quality checks score drafts against a rubric, and anything flagged goes to a reviewer before publishing. #AI',
 'SCHEDULED', 1.00, TRUE, NOW() - INTERVAL '21 hours', NOW() - INTERVAL '19 hours'),
(6, 10, 'facebook',
 E'Industry report: social scheduling tools consolidate in 2026\n\nA new industry report tracks consolidation in the social scheduling market, with several acquisitions over the past year. Buyers are prioritizing tools that combine publishing, approvals and analytics.\n\nWhy it matters: market shifts change which tools and channels deserve investment.\n\nRead more: https://example.com/growth-notes/scheduling-tools-report\n\n#IndustryNews #MarTech',
 'APPROVED', 1.00, TRUE, NOW() - INTERVAL '1 day 2 hours', NOW() - INTERVAL '1 day 1 hour');

INSERT INTO pipeline_events (source_item_id, event_type, payload, created_at) VALUES
(10, 'SOURCE_DISCOVERED', '{"source": "Growth Notes", "worker": "monitoring.py", "feed_type": "RSS"}', NOW() - INTERVAL '1 day 4 hours'),
(9,  'SOURCE_DISCOVERED', '{"source": "Signal Weekly", "worker": "monitoring.py", "feed_type": "RSS"}', NOW() - INTERVAL '1 day'),
(10, 'CLASSIFIED', '{"category": "Industry News", "relevance_score": 0.63, "decision": "RELEVANT", "model": "simulated-classifier-v1"}', NOW() - INTERVAL '1 day 3 hours'),
(10, 'GENERATED', '{"generated_content_id": 6, "platform": "facebook", "platform_label": "Facebook Page", "model": "simulated-generator-v1"}', NOW() - INTERVAL '1 day 2 hours'),
(10, 'QC_PASSED', '{"generated_content_id": 6, "platform": "facebook", "score": 1.0, "status": "DRAFT", "rubric": "simulated-rubric-v1"}', NOW() - INTERVAL '1 day 2 hours'),
(10, 'APPROVED', '{"generated_content_id": 6, "platform": "facebook", "previous_status": "DRAFT", "reviewer": "demo-user"}', NOW() - INTERVAL '1 day 1 hour'),
(9,  'CLASSIFIED', '{"category": "AI & Machine Learning", "relevance_score": 0.91, "decision": "RELEVANT", "model": "simulated-classifier-v1"}', NOW() - INTERVAL '23 hours'),
(9,  'GENERATED', '{"generated_content_id": 4, "platform": "linkedin", "platform_label": "LinkedIn", "model": "simulated-generator-v1"}', NOW() - INTERVAL '22 hours'),
(9,  'QC_PASSED', '{"generated_content_id": 4, "platform": "linkedin", "score": 1.0, "status": "DRAFT", "rubric": "simulated-rubric-v1"}', NOW() - INTERVAL '22 hours'),
(9,  'GENERATED', '{"generated_content_id": 5, "platform": "x", "platform_label": "X (Twitter)", "model": "simulated-generator-v1"}', NOW() - INTERVAL '21 hours'),
(9,  'QC_PASSED', '{"generated_content_id": 5, "platform": "x", "score": 1.0, "status": "DRAFT", "rubric": "simulated-rubric-v1"}', NOW() - INTERVAL '21 hours'),
(9,  'APPROVED', '{"generated_content_id": 4, "platform": "linkedin", "previous_status": "DRAFT", "reviewer": "demo-user"}', NOW() - INTERVAL '20 hours'),
(9,  'SCHEDULED', '{"generated_content_id": 5, "platform": "x", "publish_job": "simulated"}', NOW() - INTERVAL '19 hours'),
(9,  'PUBLISHED', '{"generated_content_id": 4, "platform": "linkedin", "adapter": "LinkedInAdapter (simulated)"}', NOW() - INTERVAL '18 hours'),
(8,  'SOURCE_DISCOVERED', '{"source": "Compliance Desk", "worker": "monitoring.py", "feed_type": "HTML"}', NOW() - INTERVAL '8 hours'),
(8,  'CLASSIFIED', '{"category": "Security & Compliance", "relevance_score": 0.69, "decision": "RELEVANT", "model": "simulated-classifier-v1"}', NOW() - INTERVAL '7 hours 30 minutes'),
(8,  'GENERATED', '{"generated_content_id": 3, "platform": "x", "platform_label": "X (Twitter)", "model": "simulated-generator-v1"}', NOW() - INTERVAL '7 hours'),
(8,  'QC_PASSED', '{"generated_content_id": 3, "platform": "x", "score": 1.0, "status": "DRAFT", "rubric": "simulated-rubric-v1"}', NOW() - INTERVAL '7 hours'),
(7,  'SOURCE_DISCOVERED', '{"source": "Feedline", "worker": "monitoring.py", "feed_type": "RSS"}', NOW() - INTERVAL '6 hours'),
(7,  'CLASSIFIED', '{"category": "Social Media Trends", "relevance_score": 0.81, "decision": "RELEVANT", "model": "simulated-classifier-v1"}', NOW() - INTERVAL '5 hours 30 minutes'),
(7,  'GENERATED', '{"generated_content_id": 1, "platform": "instagram", "platform_label": "Instagram Business", "model": "simulated-generator-v1"}', NOW() - INTERVAL '5 hours'),
(7,  'QC_FAILED', '{"generated_content_id": 1, "platform": "instagram", "score": 0.8, "status": "NEEDS_REVIEW", "reason": "Instagram requires media attached to posts", "rubric": "simulated-rubric-v1"}', NOW() - INTERVAL '5 hours'),
(7,  'GENERATED', '{"generated_content_id": 2, "platform": "linkedin", "platform_label": "LinkedIn", "model": "simulated-generator-v1"}', NOW() - INTERVAL '4 hours 50 minutes'),
(7,  'QC_PASSED', '{"generated_content_id": 2, "platform": "linkedin", "score": 1.0, "status": "DRAFT", "rubric": "simulated-rubric-v1"}', NOW() - INTERVAL '4 hours 50 minutes'),
(6,  'SOURCE_DISCOVERED', '{"source": "Brandcraft Journal", "worker": "monitoring.py", "feed_type": "RSS"}', NOW() - INTERVAL '4 hours'),
(6,  'CLASSIFIED', '{"category": "Marketing Strategy", "relevance_score": 0.74, "decision": "RELEVANT", "model": "simulated-classifier-v1"}', NOW() - INTERVAL '3 hours 30 minutes'),
(5,  'SOURCE_DISCOVERED', '{"source": "Pipeline Digest", "worker": "monitoring.py", "feed_type": "RSS"}', NOW() - INTERVAL '3 hours'),
(5,  'CLASSIFIED', '{"category": "AI & Machine Learning", "relevance_score": 0.88, "decision": "RELEVANT", "model": "simulated-classifier-v1"}', NOW() - INTERVAL '2 hours 40 minutes'),
(4,  'SOURCE_DISCOVERED', '{"source": "Growth Notes", "worker": "monitoring.py", "feed_type": "RSS"}', NOW() - INTERVAL '2 hours'),
(3,  'SOURCE_DISCOVERED', '{"source": "Compliance Desk", "worker": "monitoring.py", "feed_type": "HTML"}', NOW() - INTERVAL '1 hour 20 minutes'),
(2,  'SOURCE_DISCOVERED', '{"source": "Feedline", "worker": "monitoring.py", "feed_type": "RSS"}', NOW() - INTERVAL '50 minutes'),
(1,  'SOURCE_DISCOVERED', '{"source": "Signal Weekly", "worker": "monitoring.py", "feed_type": "RSS"}', NOW() - INTERVAL '35 minutes');

SELECT setval('source_items_id_seq',       GREATEST(1000, (SELECT MAX(id) FROM source_items)));
SELECT setval('generated_contents_id_seq', GREATEST(1000, (SELECT MAX(id) FROM generated_contents)));

COMMIT;
