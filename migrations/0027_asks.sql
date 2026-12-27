-- Who made a link: 'run' the owner or an admin, 'own' the housemate for the own room, 'mate' another housemate, after the yes of the person whose room it is.
-- about: what a housemate wrote about the friend. Only that person and the person whose room it is read it. It goes with a no, with an unused end, and with the row.
ALTER TABLE stays ADD COLUMN via TEXT NOT NULL DEFAULT 'run';
ALTER TABLE stays ADD COLUMN about TEXT;
