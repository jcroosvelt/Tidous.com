-- Mot de passe confirmé récemment, exigé avant une action sur l'argent.
ALTER TABLE sessions ADD COLUMN confirmed_at timestamptz;

-- Ce qui trace l'argent ne s'efface pas, même par erreur.
CREATE FUNCTION money_is_kept() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Une trace d''argent ne s''efface pas'; END $$;
CREATE TRIGGER orders_kept BEFORE DELETE ON orders FOR EACH ROW EXECUTE FUNCTION money_is_kept();
CREATE TRIGGER transactions_kept BEFORE DELETE ON payment_transactions FOR EACH ROW EXECUTE FUNCTION money_is_kept();
CREATE TRIGGER payouts_kept BEFORE UPDATE OR DELETE ON creator_payouts FOR EACH ROW EXECUTE FUNCTION money_is_kept();
-- Le journal non plus. Seule exception : l'auteur s'efface quand son compte est supprimé de la base.
CREATE FUNCTION audit_is_kept() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.actor_user_id IS NULL AND (to_jsonb(NEW) - 'actor_user_id') = (to_jsonb(OLD) - 'actor_user_id') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Une ligne du journal ne se change pas';
END $$;
CREATE TRIGGER audit_kept BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION audit_is_kept();
