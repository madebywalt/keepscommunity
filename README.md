# Keeps Community

One tool for a house that people share: co-living, co-housing, roommates. A board, shared tasks, bookings, decisions and the list of who lives there, in one place.

Website: https://keepscommunity.com

- **Board**: posts and replies for the whole house. Pin the ones that matter.
- **Tasks**: who does what, and what is late.
- **Bookings**: the guest room by the night, other things by the hour. Two people can never book the same time.
- **Room offers and booking links**: a housemate who is away offers the room, and a friend books it by a link, with an emailed code.
- **Decisions, Who's home, Shopping list, House news.**
- **Investors** see only the posts that you share with them.
- **Download everything** at any time.

Keeps Community moves no money and never sees a card. A guest pays the host directly.

## Two addresses

The app has two addresses, and one Worker serves both:

- `app.` is for the people who run the house: owners, admins and staff.
- `my.` is for the people who live in it, and for investors.

Each has its own sign-in and its own cookie. A person who does both has a place on each. One install is one house.

## Try it on your computer

You need Node.js 22.19 or newer. You need no account and no email for this.

```
git clone <this repository> keepscommunity
cd keepscommunity
npm install
npm run dev
```

1. Open http://app.localhost:8787 in Chrome, Edge or Firefox.
2. Type `you@example.com`. That is the owner in the local settings (`wrangler.dev.jsonc`).
3. Press Continue. The code shows on the screen, because no email goes out here. Type it.
4. Write your name. You are on Home, with the three first steps of a new house.

The people who live in the house sign in at http://my.localhost:8787 after you invite them.

To look around a house with made-up people instead, run `npm run sample` and open http://localhost:8788/?sample. Add `&as=owner`, `&as=investor` or `&as=new` for the other sides.

`npm test` runs the tests. They need no network.

## Run it for your house

You need:

- A free Cloudflare account, with your domain on it. The app needs two addresses, such as `app.example.com` and `my.example.com`.
- A Resend account, with your domain verified, to send the sign-in codes and invites.

1. Sign in to Cloudflare and make the database:

   ```
   npx wrangler login
   npx wrangler d1 create keeps-community
   ```

   If it asks to add the database to your configuration, answer no. You do that in step 2.

2. Open `wrangler.jsonc`. Put in the database id from that command, and fill in every value marked `<...>`: your two addresses (each one twice) and the name of your house. Then change `MAIL_FROM` to your own name and sending address. Keep the `< >` around that address, as in `Maple House <hello@example.com>`.

3. Make the tables and put the app online. It stays closed until step 4.

   ```
   npm run setup
   ```

4. Add the secrets. The first two are random values, and you never need to see them. Without `CODE_PEPPER`, or with one of less than 32 characters, every code stays closed: sign-in, booking links and changes to how someone gets paid. For `OWNER_EMAILS`, type your own email, or more than one with a comma between.

   ```
   openssl rand -hex 32 | npx wrangler secret put CODE_PEPPER
   openssl rand -hex 32 | npx wrangler secret put LIMIT_KEY
   npx wrangler secret put RESEND_API_KEY
   npx wrangler secret put OWNER_EMAILS
   ```

5. Open your `app.` address. Type your email, then the code that you get. The first owner who signs in starts the house.

6. Add your rooms, and invite the people who live there. Do you live there too? Then invite yourself.

## Sign-in

- **Everyone gets an emailed code.** There are no passwords. A code works once, for 10 minutes, in the browser that asked for it.
- **Owners** are in `OWNER_EMAILS`. Take an address out, and that person is out at once. Check the spelling: a person who is not in the list also loses their open invites, bookings and payment name.
- **Admins, staff and look-only people**: add them in Settings, Team. **Residents and investors**: invite them in Members.
- The sign-in page never says if an address has an account.
- `KEEPS_WATCH` stays `off` when you run the app yourself. It is the shared sign-in of the hosted Keeps apps. The settings and files for it, for sign-up with payment and for house addresses do nothing while it is off.

## Settings you may want

- `TERMS_URL`, `PRIVACY_URL`, `CONTACT_EMAIL`: your own pages and address. Empty: the app shows none. You hold the data of the people in your house, so tell them what you keep.
- `SIGNIN_OPEN`: `off` closes the sign-in for everyone.

## Update

```
git pull --rebase --autostash
npm install
npm run deploy
```

The first command keeps your own values in `wrangler.jsonc`. If it reports a conflict there, keep your values and add the new lines. `npm run deploy` first adds the new tables, then puts the new code online. To keep a copy of your data first: `npx wrangler d1 export keeps-community --remote --output=backup.sql`. That file holds people's names, emails and messages. Never commit it.

## Data

This repository holds code, the database tables and made-up sample data only. Your data is only in your own database. An hourly run deletes old codes, counters and ended invites.

## Hosted

Rather not run a server? Hosted Keeps Community: https://keepscommunity.com

## License

Keeps Community is released under the GNU Affero General Public License v3.0 (AGPL-3.0). See `LICENSE`.
In plain words: you can use, change and share the code for free. If you change it and offer it to others as an online service, you share your changes under the same license.

Copyright (C) 2026 Swamp Kitten LLC.
