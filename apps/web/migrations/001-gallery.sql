ALTER TABLE ecsite_products ADD COLUMN gallery TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(gallery) AND json_array_length(gallery)<=5);
