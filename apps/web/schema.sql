CREATE TABLE IF NOT EXISTS ecsite_products (
 id INTEGER PRIMARY KEY,
 name TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL,
 price INTEGER NOT NULL CHECK (price BETWEEN 1 AND 10000000),
 active INTEGER NOT NULL DEFAULT 0,
 approval TEXT NOT NULL DEFAULT 'pending' CHECK (approval IN ('pending','approved','rejected')),
 image_webp TEXT NOT NULL,
 gallery TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(gallery) AND json_array_length(gallery)<=5),
 reviewed_by TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS ecsite_test_orders (
 id TEXT PRIMARY KEY, items TEXT NOT NULL, total INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT '受付', created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
