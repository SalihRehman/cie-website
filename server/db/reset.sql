-- Drops every CIE table, including users, brands and connections.
-- Used only by `npm run db:reset`. Never run against data you want to keep.
DROP TABLE IF EXISTS audit_log, publish_results, publish_jobs, oauth_states,
  platform_connections, pipeline_events, generated_contents, source_items,
  sources, brands, users CASCADE;
