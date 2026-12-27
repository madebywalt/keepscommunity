-- A house gets its own address one by one, by hand (scripts/give-address.sh), after Keeps Watch saved the same address for its company. From then on
-- its staff are only there. The names that were given to every house before were never in use, so they go.
UPDATE houses SET address = NULL;
-- One way in: Keeps Watch brings the person to the address of the house, so app. hands nobody over any more.
DROP TABLE house_tickets;
