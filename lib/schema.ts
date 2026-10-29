// 앱이 처음 뜰 때 빈 DB에 만드는 테이블. 여러 번 실행해도 안전하도록 IF NOT EXISTS만 쓴다.
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS teams (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  team_id INT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('leader', 'member')),
  github_login TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS meetings (
  id SERIAL PRIMARY KEY,
  team_id INT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  meeting_date DATE NOT NULL,
  raw_text TEXT NOT NULL,
  uploaded_by INT REFERENCES users(id) ON DELETE SET NULL,
  ai_status TEXT NOT NULL DEFAULT 'pending' CHECK (ai_status IN ('pending', 'done', 'failed')),
  ai_error TEXT,
  summary JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- AI 정리를 시작한 시각. 오래 '정리 중'이면 처리 중에 멈춘 것으로 보고 다시 정리할 수 있게 한다.
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS ai_started_at TIMESTAMPTZ DEFAULT now();

CREATE TABLE IF NOT EXISTS decisions (
  id SERIAL PRIMARY KEY,
  team_id INT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  meeting_id INT REFERENCES meetings(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'superseded')),
  replaces_id INT REFERENCES decisions(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tasks (
  id SERIAL PRIMARY KEY,
  team_id INT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  meeting_id INT REFERENCES meetings(id) ON DELETE SET NULL,
  decision_id INT REFERENCES decisions(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  done_criteria TEXT NOT NULL DEFAULT '',
  assignee_id INT REFERENCES users(id) ON DELETE SET NULL,
  due_date DATE,
  status TEXT NOT NULL CHECK (status IN ('needs_check', 'pending_accept', 'in_progress', 'in_review', 'done')),
  suggestion JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS issues (
  id SERIAL PRIMARY KEY,
  task_id INT NOT NULL UNIQUE REFERENCES tasks(id) ON DELETE CASCADE,
  team_id INT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  number INT NOT NULL,
  github_state TEXT NOT NULL CHECK (github_state IN ('unlinked', 'linked', 'failed')),
  github_url TEXT,
  github_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reviews (
  id SERIAL PRIMARY KEY,
  task_id INT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  pr_url TEXT NOT NULL,
  pr_body TEXT NOT NULL,
  verdict TEXT CHECK (verdict IN ('충족', '일부 충족', '불일치')),
  reasons JSONB,
  ai_error TEXT,
  requested_by INT REFERENCES users(id) ON DELETE SET NULL,
  confirmed_by INT REFERENCES users(id) ON DELETE SET NULL,
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS change_proposals (
  id SERIAL PRIMARY KEY,
  task_id INT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  old_decision TEXT NOT NULL,
  new_decision TEXT NOT NULL,
  new_decision_id INT REFERENCES decisions(id) ON DELETE SET NULL,
  new_title TEXT NOT NULL,
  new_description TEXT NOT NULL,
  new_done_criteria TEXT NOT NULL,
  source_meeting_id INT REFERENCES meetings(id) ON DELETE SET NULL,
  proposed_by INT REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved')),
  approved_by INT REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS task_events (
  id SERIAL PRIMARY KEY,
  task_id INT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  actor_id INT REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 로그인 실패·AI 호출 횟수 제한에 쓰는 기록. 10분 단위로 세고 하루 지난 기록은 지운다.
CREATE TABLE IF NOT EXISTS rate_events (
  id SERIAL PRIMARY KEY,
  bucket TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rate_events_bucket_idx ON rate_events (bucket, created_at);
CREATE INDEX IF NOT EXISTS tasks_team_status_idx ON tasks (team_id, status);
CREATE INDEX IF NOT EXISTS tasks_assignee_idx ON tasks (assignee_id);
CREATE INDEX IF NOT EXISTS meetings_team_idx ON meetings (team_id, created_at DESC);
CREATE INDEX IF NOT EXISTS decisions_team_idx ON decisions (team_id, status);
CREATE INDEX IF NOT EXISTS task_events_task_idx ON task_events (task_id, created_at);
`
