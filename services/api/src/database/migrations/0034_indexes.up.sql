-- Recherches fréquentes qui lisaient toute la table. Rien n’est modifié dans les données.
CREATE INDEX IF NOT EXISTS message_audio_sender_idx ON message_audio (sender_id, created_at);
CREATE INDEX IF NOT EXISTS message_audio_conversation_idx ON message_audio (conversation_id);
CREATE INDEX IF NOT EXISTS uploads_owner_idx ON uploads (owner_user_id, created_at);
CREATE INDEX IF NOT EXISTS entitlements_creator_idx ON entitlements (creator_id);
CREATE INDEX IF NOT EXISTS entitlements_video_idx ON entitlements (video_id);
CREATE INDEX IF NOT EXISTS orders_creator_idx ON orders (creator_id);
CREATE INDEX IF NOT EXISTS orders_entitlement_idx ON orders (entitlement_id);
CREATE INDEX IF NOT EXISTS orders_video_idx ON orders (video_id);
CREATE INDEX IF NOT EXISTS payment_transactions_order_idx ON payment_transactions (order_id);
CREATE INDEX IF NOT EXISTS video_comments_parent_idx ON video_comments (parent_id);
CREATE INDEX IF NOT EXISTS watch_history_video_idx ON watch_history (video_id);
CREATE INDEX IF NOT EXISTS push_tokens_session_idx ON push_tokens (session_id);
CREATE INDEX IF NOT EXISTS web_push_session_idx ON web_push_subscriptions (session_id);
