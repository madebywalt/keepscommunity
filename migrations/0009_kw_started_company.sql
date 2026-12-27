-- A house that started in Keeps Watch always has its company, and no company starts two houses.
CREATE TRIGGER houses_kw_started_insert BEFORE INSERT ON houses WHEN NEW.kw_started <> 0 AND (NEW.kw_company IS NULL OR NEW.kw_company = '') BEGIN SELECT RAISE(ABORT, 'a started house needs its company'); END;
CREATE TRIGGER houses_kw_started_update BEFORE UPDATE OF kw_started, kw_company ON houses WHEN NEW.kw_started <> 0 AND (NEW.kw_company IS NULL OR NEW.kw_company = '') BEGIN SELECT RAISE(ABORT, 'a started house needs its company'); END;
CREATE UNIQUE INDEX houses_kw_started_company ON houses(kw_company) WHERE kw_started = 1;
