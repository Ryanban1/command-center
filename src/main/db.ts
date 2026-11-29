import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const MIGRATIONS: string[] = [
    `
  CREATE TABLE completed (
    id           TEXT PRIMARY KEY,   -- Canvas or manual item ID
    completed_at TEXT NOT NULL       -- ISO date
  );

  CREATE TABLE manual_items (
    id         TEXT PRIMARY KEY,
    title      TEXT NOT NULL,
    course     TEXT NOT NULL DEFAULT '',
    due_at     TEXT NOT NULL,        -- ISO date
    created_at TEXT NOT NULL
  );

  CREATE TABLE notified (
    key    TEXT PRIMARY KEY,         -- "itemId@dueAt"
    due_at TEXT NOT NULL
  );
  `,
  `
  CREATE TABLE applications (
    id          TEXT PRIMARY KEY,
    company     TEXT NOT NULL,
    role        TEXT NOT NULL,
    status      TEXT NOT NULL
                CHECK (status IN ('applied', 'oa', 'interview', 'offer', 'rejected', 'withdrawn')),
    link        TEXT NOT NULL DEFAULT '',
    location    TEXT NOT NULL DEFAULT '',
    notes       TEXT NOT NULL DEFAULT '',
    applied_at  TEXT NOT NULL,       -- ISO date
    deadline_at TEXT,                -- optional, e.g. when an OA is due (NULL = none)
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
  );

  -- Every status an application has ever had, with when it changed
  CREATE TABLE status_history (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    status         TEXT NOT NULL,
    changed_at     TEXT NOT NULL
  );

  -- Indexes make these lookups fast as the tables grow
  CREATE INDEX idx_status_history_application ON status_history (application_id, changed_at);
  CREATE INDEX idx_applications_status ON applications (status);
  `,
  `
  -- 1. Drop everything after the FIRST time each application reached its current status
  --    (e.g. Applied -> OA -> back to Applied: the OA entry was a mistake)
  DELETE FROM status_history
  WHERE id > (
    SELECT MIN(h.id)
    FROM status_history h
    JOIN applications a ON a.id = h.application_id
    WHERE h.application_id = status_history.application_id AND h.status = a.status
  );

  -- 2. Keep only the first entry for each status
  DELETE FROM status_history
  WHERE id NOT IN (SELECT MIN(id) FROM status_history GROUP BY application_id, status);

  -- 3. The Applied entry always matches the application's applied date
  UPDATE status_history
  SET changed_at = (SELECT applied_at FROM applications a WHERE a.id = status_history.application_id)
  WHERE status = 'applied';
  `,
  `
  ALTER TABLE status_history ADD COLUMN label TEXT NOT NULL DEFAULT '';
  `,
  `
  ALTER TABLE status_history ADD COLUMN user_set_date INTEGER NOT NULL DEFAULT 0;

  -- Existing entries dated in the future can only have been set by you
  UPDATE status_history SET user_set_date = 1
  WHERE status != 'applied' AND changed_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
  `,
  `CREATE TABLE google_accounts (
     email           TEXT PRIMARY KEY,
     refresh_token   BLOB NOT NULL,              -- encrypted with safeStorage (Keychain)
     connected_at    TEXT NOT NULL,
     needs_reconnect INTEGER NOT NULL DEFAULT 0  -- 1 when Google says the sign-in expired
   );`,
  `
  ALTER TABLE google_accounts ADD COLUMN last_synced_at TEXT; -- NULL until the first check

  CREATE TABLE emails (
    account_email TEXT NOT NULL REFERENCES google_accounts(email) ON DELETE CASCADE,
    id            TEXT NOT NULL,   -- Gmail's message ID
    thread_id     TEXT NOT NULL,
    from_name     TEXT NOT NULL,
    from_address  TEXT NOT NULL,
    subject       TEXT NOT NULL,
    snippet       TEXT NOT NULL,   -- Gmail's ~200-character preview
    received_at   TEXT NOT NULL,
    PRIMARY KEY (account_email, id)
  );

  CREATE INDEX emails_received ON emails (received_at);
  `,
  `
  CREATE TABLE blocked_senders (
    pattern    TEXT PRIMARY KEY, -- 'news@nytimes.com' (one address) or '@nytimes.com' (a whole domain)
    created_at TEXT NOT NULL
  );

  DELETE FROM emails;                                -- throw out what the old, broader search found
  UPDATE google_accounts SET last_synced_at = NULL;  -- so the next check searches the last 30 days again
  `,
  `
  UPDATE google_accounts SET last_synced_at = NULL;
  `,
  `
  CREATE TABLE email_ai (
    account_email TEXT NOT NULL,
    id            TEXT NOT NULL,
    model         TEXT NOT NULL,  -- which model answered, e.g. 'qwen3.5:9b'
    kind          TEXT NOT NULL,  -- an email kind, or 'unrelated'
    company       TEXT,           -- NULL if the model couldn't tell
    created_at    TEXT NOT NULL,
    PRIMARY KEY (account_email, id),
    FOREIGN KEY (account_email, id) REFERENCES emails (account_email, id) ON DELETE CASCADE
  );
  `,
  `
  CREATE TABLE email_decisions (
    account_email TEXT NOT NULL,
    id            TEXT NOT NULL,
    decision      TEXT NOT NULL CHECK (decision IN ('accepted', 'dismissed')),
    decided_at    TEXT NOT NULL,
    PRIMARY KEY (account_email, id),
    FOREIGN KEY (account_email, id) REFERENCES emails (account_email, id) ON DELETE CASCADE
  );
  `,
  `
  -- Which application an accepted "add" suggestion created, so a second confirmation
  -- email from the same company can still be offered as its own application.
  ALTER TABLE email_decisions ADD COLUMN application_id TEXT;
  `,
];

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
    if (db) return db;

    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    db = new DatabaseSync(path.join(app.getPath('userData'), 'command-center.db'));
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA foreign_keys = ON');

    migrate(db);
    importLegacyJson(db);
    return db;
}

export function closeDb(): void {
    db?.close();
    db = null;
}

export function transaction<T>(fn: () => T): T {
    const database = getDb();
    database.exec('BEGIN');
    try {
        const result = fn();
        database.exec('COMMIT');
        return result;
    } catch (err) {
        database.exec('ROLLBACK');
        throw err;
    }
}

function migrate(database: DatabaseSync): void {
    const { user_version: current } = database.prepare('PRAGMA user_version').get() as {
        user_version: number;
    };

    for (let version = current + 1; version <= MIGRATIONS.length; version++) {
        database.exec('BEGIN');
        try {
            database.exec(MIGRATIONS[version - 1]);
            database.exec(`PRAGMA user_version = ${version}`);
            database.exec('COMMIT');
        } catch (err) {
            database.exec('ROLLBACK');
            throw new Error(`Database migration ${version} failed: ${(err as Error).message}`);
        }
    }
}

function importLegacyJson(database: DatabaseSync): void {
    const jsonPath = path.join(app.getPath('userData'), 'user-data.json');
    if (!fs.existsSync(jsonPath)) return;

    let data: {
        completedIds?: string[];
        manualItems?: { id: string; title: string; course?: string; dueAt: string }[];
        notified?: { key: string; dueAt: string }[];
    };
    try {
        data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    } catch {
        return;
    }

    const now = new Date().toISOString();
    database.exec('BEGIN');
    try {
        const addCompleted = database.prepare('INSERT OR IGNORE INTO completed (id, completed_at) VALUES (?, ?)');
        for (const id of data.completedIds ?? []) addCompleted.run(id, now);

        const addItem = database.prepare(
            'INSERT OR IGNORE INTO manual_items (id, title, course, due_at, created_at) VALUES (?, ?, ?, ?, ?)'
        );
        for (const m of data.manualItems ?? []) addItem.run(m.id, m.title, m.course ?? '', m.dueAt, now);

        const addNotified = database.prepare('INSERT OR IGNORE INTO notified (key, due_at) VALUES (?, ?)');
        for (const n of data.notified ?? []) addNotified.run(n.key, n.dueAt);

        database.exec('COMMIT');
    } catch (err) {
        database.exec('ROLLBACK');
        console.error('Importing user-data.json failed; it was left untouched:', err);
        return;
    }

    fs.renameSync(jsonPath, `${jsonPath}.imported`);
}